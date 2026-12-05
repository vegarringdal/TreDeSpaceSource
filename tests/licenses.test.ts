// Every third-party package the app ships must carry a licence we may ship in
// a commercial, source-available product (src/generated/third-party-notices.json
// — the npm runtime deps and every crate linked into a wasm module; regenerated
// by `npm run gen:notices` on any dependency change, see CLAUDE.md).
//
// A licence expression passes when one of its OR-alternatives is made only of
// PERMISSIVE licences (`MIT OR LGPL-2.1` passes on MIT). Weak copyleft (MPL-2.0)
// is allowed only for the packages listed in REVIEWED_MPL, each a deliberate
// decision. Strong copyleft or non-commercial terms never pass.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

type Notice = Readonly<{
  name: string;
  version: string;
  license: string | null;
  text: string | null;
  kind: string;
}>;

type Expr =
  | Readonly<{ op: 'id'; id: string }>
  | Readonly<{ op: 'and' | 'or'; left: Expr; right: Expr }>;

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

/** Licences with no copyleft and no field-of-use limits (SPDX ids). */
const PERMISSIVE = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSL-1.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'SGI-B-2.0',
  'Unicode-3.0',
  'Unicode-DFS-2016',
  'Unlicense',
  'Zlib',
]);

/**
 * MPL-2.0 packages we ship knowingly. MPL's copyleft is per file: shipping is
 * fine with the licence text and a link to the source (the notices carry
 * both), but a file of theirs that WE modify must be published under MPL-2.0.
 * All are used unmodified: ifc-lite is git-pinned (never vendored), mediabunny
 * comes from npm. Add a package here only after that review.
 */
const REVIEWED_MPL = new Set(['ifc-lite-core', 'ifc-lite-geometry', 'ifc-lite-processing', 'mediabunny']);

const NOTICES_PATH = 'src/generated/third-party-notices.json';

// -----------------------------------------------------------------------------
// Helper functions
// -----------------------------------------------------------------------------

function isNotice(v: unknown): v is Notice {
  return typeof v === 'object' && v !== null && 'name' in v && 'license' in v && 'text' in v;
}

function readNotices(): readonly Notice[] {
  const doc: unknown = JSON.parse(readFileSync(NOTICES_PATH, 'utf8'));
  if (typeof doc !== 'object' || doc === null || !('packages' in doc) || !Array.isArray(doc.packages)) {
    throw new Error(`${NOTICES_PATH}: no packages array`);
  }
  return doc.packages.filter(isNotice);
}

/** Tokens of an SPDX expression; the legacy `A/B` form is read as `A OR B`. */
function tokenize(expr: string): string[] {
  return expr
    .replace(/\//g, ' OR ')
    .replace(/([()])/g, ' $1 ')
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

/**
 * Parse an SPDX licence expression (AND binds tighter than OR; `X WITH exc`
 * is judged as X — every exception in use only grants more). Throws on a
 * malformed expression: the test then fails on it.
 */
function parseSpdx(expr: string): Expr {
  const tokens = tokenize(expr);
  let pos = 0;
  const peek = (): string | undefined => tokens[pos];
  const next = (): string => {
    const t = tokens[pos];
    if (t === undefined) {
      throw new Error(`unexpected end of "${expr}"`);
    }
    pos += 1;
    return t;
  };
  const atom = (): Expr => {
    const t = next();
    if (t === '(') {
      const inner = orExpr();
      if (next() !== ')') {
        throw new Error(`unbalanced "${expr}"`);
      }
      return inner;
    }
    if (peek() === 'WITH') {
      next();
      next();
    }
    return { op: 'id', id: t };
  };
  const andExpr = (): Expr => {
    let left = atom();
    while (peek() === 'AND') {
      next();
      left = { op: 'and', left, right: atom() };
    }
    return left;
  };
  const orExpr = (): Expr => {
    let left = andExpr();
    while (peek() === 'OR') {
      next();
      left = { op: 'or', left, right: andExpr() };
    }
    return left;
  };
  const tree = orExpr();
  if (pos !== tokens.length) {
    throw new Error(`trailing tokens in "${expr}"`);
  }
  return tree;
}

/** Whether `e` can be satisfied with the licences `allowed` lets through. */
function satisfiable(e: Expr, allowed: (id: string) => boolean): boolean {
  if (e.op === 'id') {
    return allowed(e.id);
  }
  if (e.op === 'and') {
    return satisfiable(e.left, allowed) && satisfiable(e.right, allowed);
  }
  return satisfiable(e.left, allowed) || satisfiable(e.right, allowed);
}

/** Whether package `name` under `license` may ship. */
function mayShip(name: string, license: string): boolean {
  return satisfiable(
    parseSpdx(license),
    (id) => PERMISSIVE.has(id) || (id === 'MPL-2.0' && REVIEWED_MPL.has(name)),
  );
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('shipped third-party licences', () => {
  const notices = readNotices();

  it('lists the shipped packages', () => {
    expect(notices.length).toBeGreaterThan(50);
  });

  it('has a licence and its text for every package', () => {
    const missing = notices.filter((n) => !n.license || !n.text?.trim()).map((n) => `${n.name} ${n.version}`);
    expect(missing).toEqual([]);
  });

  it('ships nothing under a licence we may not ship', () => {
    const refused = notices
      .filter((n) => n.license !== null && !mayShip(n.name, n.license))
      .map((n) => `${n.name} ${n.version}: ${n.license}`);
    expect(refused).toEqual([]);
  });

  it('keeps the reviewed MPL-2.0 list to packages still shipped', () => {
    const shipped = new Set(notices.map((n) => n.name));
    expect([...REVIEWED_MPL].filter((name) => !shipped.has(name))).toEqual([]);
  });
});

describe('the licence rule', () => {
  it('passes an expression with one permissive alternative', () => {
    expect(mayShip('x', 'MIT OR Apache-2.0 OR LGPL-2.1-or-later')).toBe(true);
    expect(mayShip('x', '(MIT OR Apache-2.0) AND Unicode-3.0')).toBe(true);
    expect(mayShip('x', 'Apache-2.0 WITH LLVM-exception OR MIT')).toBe(true);
    expect(mayShip('x', 'MIT/Apache-2.0')).toBe(true);
  });

  it('refuses copyleft and non-commercial terms', () => {
    for (const lic of ['GPL-3.0-only', 'AGPL-3.0-or-later', 'LGPL-2.1-only', 'SSPL-1.0', 'BUSL-1.1', 'CC-BY-NC-4.0']) {
      expect(mayShip('x', lic)).toBe(false);
    }
    expect(mayShip('x', 'MIT AND GPL-2.0-only')).toBe(false);
  });

  it('allows MPL-2.0 only for reviewed packages', () => {
    expect(mayShip('mediabunny', 'MPL-2.0')).toBe(true);
    expect(mayShip('some-new-lib', 'MPL-2.0')).toBe(false);
  });

  it('refuses an unknown or malformed licence', () => {
    expect(mayShip('x', 'LicenseRef-Custom')).toBe(false);
    expect(() => parseSpdx('(MIT OR')).toThrow();
  });
});
