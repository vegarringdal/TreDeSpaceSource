// Validation for the host API's per-tab settings setters. Pure (no store, no
// protocol import) so the rules are unit-testable: the handler passes the
// tab's key list, the defaults and the enum lists, and turns a returned error
// into ApiError.
import type { NavState } from '../../state/viewer/nav.state';
import type { ViewerState } from '../../state/viewer/viewer.state';
import { VIEWER_ENUM_VALUES } from '../../state/viewer/viewerSettingsGroups';
import { colorToHex } from '../color/hexColor';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

/** A validated patch for settings shape `T`, or why it was refused. */
export type PatchOutcome<T> = { ok: true; patch: Partial<T>; reset: boolean } | { ok: false; error: string };

/** A store's string/number-literal settings and their allowed values. */
type EnumLists = Readonly<Record<string, readonly (string | number)[]>>;

/** The one payload key that is not a setting. */
export const RESET_KEY = 'reset';

/** Settings → Navigation's literal settings. */
const NAV_ENUM_VALUES = {
  mode: ['orbit', 'fly', 'walk'],
  fovAxis: ['vertical', 'horizontal'],
} as const satisfies { mode: readonly NavState['mode'][]; fovAxis: readonly NavState['fovAxis'][] };

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

const isColorKey = (k: string): boolean => k.endsWith('Color');

/** One value checked against the shape of its default: enums against their
 *  list, colours normalised to '#rrggbb' (CSS names accepted), the rest by
 *  primitive type. Returns the value to store or an error message. */
function checkValue(
  key: string,
  value: unknown,
  fallback: unknown,
  enums: EnumLists,
): { value?: unknown; error?: string } {
  if (Object.hasOwn(enums, key)) {
    const allowed = enums[key];
    if (typeof value !== 'string' && typeof value !== 'number') {
      return { error: `${key} must be one of ${allowed.join(', ')}` };
    }
    if (!allowed.includes(value)) {
      return { error: `${key} must be one of ${allowed.join(', ')}` };
    }
    return { value };
  }
  if (isColorKey(key)) {
    const hex = typeof value === 'string' ? colorToHex(value) : null;
    if (hex === null) {
      return { error: `${key} must be a '#rrggbb' hex colour or a CSS colour name` };
    }
    return { value: hex };
  }
  if (Array.isArray(fallback)) {
    if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
      return { error: `${key} must be a string[]` };
    }
    return { value };
  }
  const want = typeof fallback;
  if (want === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { error: `${key} must be a finite number` };
    }
    return { value };
  }
  if (typeof value !== want) {
    return { error: `${key} must be a ${want}` };
  }
  return { value };
}

// -----------------------------------------------------------------------------
// validate
// -----------------------------------------------------------------------------

/**
 * Validate a host-supplied patch for one settings tab. Strict on purpose: an
 * unknown key is an error rather than a silent no-op, because a typo in a
 * company default would otherwise go unnoticed for good. Values are checked
 * against the defaults' shape (no range clamping — the same trust the
 * settings-file loader extends). `reset: true` is read out separately.
 */
function validatePatch<T extends object>(
  p: Record<string, unknown>,
  keys: readonly (keyof T & string)[],
  defaults: T,
  enums: EnumLists,
): PatchOutcome<T> {
  let reset = false;
  const out: Record<string, unknown> = {};
  const allowed: readonly string[] = keys;
  for (const [key, value] of Object.entries(p)) {
    if (key === RESET_KEY) {
      if (typeof value !== 'boolean') {
        return { ok: false, error: 'reset must be a boolean' };
      }
      reset = value;
      continue;
    }
    if (!allowed.includes(key)) {
      return { ok: false, error: `unknown setting '${key}' — allowed: ${allowed.join(', ')}` };
    }
    const fallback: unknown = Reflect.get(defaults, key);
    const checked = checkValue(key, value, fallback, enums);
    if (checked.error !== undefined) {
      return { ok: false, error: checked.error };
    }
    out[key] = checked.value;
  }
  // every entry was admitted by the allow-list and shape-checked above
  return { ok: true, patch: out as Partial<T>, reset };
}

/** {@link validatePatch} for a Settings tab backed by the viewer store. */
export function validateViewerPatch<K extends keyof ViewerState>(
  p: Record<string, unknown>,
  keys: readonly K[],
  defaults: Pick<ViewerState, K>,
): PatchOutcome<Pick<ViewerState, K>> {
  return validatePatch(p, keys, defaults, VIEWER_ENUM_VALUES);
}

/** {@link validatePatch} for Settings → Navigation (the nav store, every key). */
export function validateNavPatch(p: Record<string, unknown>, defaults: NavState): PatchOutcome<NavState> {
  return validatePatch(p, navKeys(defaults), defaults, NAV_ENUM_VALUES);
}

/** The nav store's keys, typed (Object.keys widens to string[]). */
export function navKeys(nav: NavState): (keyof NavState)[] {
  return Object.keys(nav).filter((k): k is keyof NavState => k in nav);
}
