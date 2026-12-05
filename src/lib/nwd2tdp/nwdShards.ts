// Several workers convert one Navisworks file side by side, each cooking its
// share of the models (the converter deals them out the same way in every
// worker and names every model as one run would). This module holds what the
// split shares and merges what the workers hand back. Pure — unit-tested.

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

/** One worker's share: shard `index` of `count`. */
export interface NwdShard {
  readonly index: number;
  readonly count: number;
}

/** What one worker hands back (the worker's `convert` result). */
export interface NwdShardOutput {
  /** Cooked files written to OPFS temp/nwd-import/. */
  readonly files: readonly { name: string; size: number }[];
  /** status_file.json text, if the worker wrote one. */
  readonly status: string | null;
}

type StatusDoc = Record<string, unknown>;

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

/** A root estimated above this many triangles is cut into spatially compact
 *  pieces along the file's BVH, each its own model. Bounds what one model
 *  costs to build and cook (a 35 M triangle root peaked at 1.25 GB of wasm
 *  memory as one model), and gives the workers pieces to share. */
export const NWD_MODEL_TRIANGLES = 4_000_000;

// -----------------------------------------------------------------------------
// Helper functions
// -----------------------------------------------------------------------------

function isRecord(v: unknown): v is StatusDoc {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseStatus(text: string | null): StatusDoc | null {
  if (text === null) {
    return null;
  }

  try {
    const doc: unknown = JSON.parse(text);
    return isRecord(doc) ? doc : null;
  } catch {
    return null;
  }
}

function arrayOf(doc: StatusDoc, key: string): unknown[] {
  const v = doc[key];
  return Array.isArray(v) ? v : [];
}

/** The strings under `key` in every document, each once, in first-seen order
 *  (every worker repeats the file's own warnings and notes). */
function unionOf(docs: readonly StatusDoc[], key: string): string[] {
  const seen = new Set<string>();
  for (const doc of docs) {
    for (const v of arrayOf(doc, key)) {
      if (typeof v === 'string') {
        seen.add(v);
      }
    }
  }
  return [...seen];
}

/** One status file from the workers' own: every worker's models, in worker
 *  order; the warnings and notes once each; the header of the first. A single
 *  status (one worker, or the others wrote none) is returned unchanged. */
export function mergeNwdStatus(statuses: readonly (string | null)[]): string | null {
  const texts = statuses.filter((s): s is string => s !== null);
  if (texts.length <= 1) {
    return texts[0] ?? null;
  }

  const docs = texts.map(parseStatus).filter((d): d is StatusDoc => d !== null);
  const first = docs[0];
  if (!first) {
    return texts[0] ?? null;
  }

  const notes = unionOf(docs, 'notes');
  const merged: StatusDoc = {
    ...first,
    models: docs.flatMap((d) => arrayOf(d, 'models')),
    warnings: unionOf(docs, 'warnings'),
  };
  if (notes.length > 0) {
    merged.notes = notes;
  }
  return JSON.stringify(merged);
}

/** The workers' outputs as one: every cooked file (the converter names them
 *  apart across workers) and one status file. */
export function mergeNwdOutputs(outputs: readonly NwdShardOutput[]): NwdShardOutput {
  return {
    files: outputs.flatMap((o) => o.files),
    status: mergeNwdStatus(outputs.map((o) => o.status)),
  };
}
