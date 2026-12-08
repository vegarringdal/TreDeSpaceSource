import type { Store } from '@treDeSpaceUI/lib/createStore';
import { parseColor } from '../../../lib/color/hexColor';
import { parseMultiColumn } from '../../../lib/color/multiColorParse';
import type { ColorRuleSpec } from '../../../lib/modeldb/modeldbWorker';
import { saveFilesActions } from '../../../state/saveFiles/saveFiles.actions';
import {
  insertFilterCollapsed,
  moveFilterCollapsed,
  removeFilterCollapsed,
  setAllFiltersCollapsed,
  toggleFilterCollapsed,
} from '../../../state/sqlReports/filterCollapse';
import { loadedIndicesForStore } from '../../../state/viewer/storeScope';
import { viewerActions } from '../../../state/viewer/viewer.actions';
import { dialogs } from '../../dialogs/dialogs.actions';
import { consoleActions } from '../console/console.actions';
import {
  type ColorRule,
  type ColorRulesMode,
  emptyFilterRow,
  emptyRule,
  type FilterRow,
  type MultiColorState,
  multiColorState,
  normalizeRules,
} from './multiColor.state';

/** A rule's stored colour → packed RGBA8 override, or null = restore the
 *  original. The panel stores hex, but a rules JSON or an old viewpoint may
 *  carry a colour name or `default`; neither must fall into the hex packer,
 *  which turns unknown text into opaque black. */
function ruleColorRGBA8(color: string | null): number | null {
  if (color == null) {
    return null;
  }
  const packed = parseColor(color);
  return packed == null || packed < 0 ? null : packed;
}

/** A ColorRule → worker spec. `multi` filters may carry a per-line color in a
 *  2nd column (TAB/comma); those colors override the rule color per fullname
 *  (perNameColor). Shared so the SQL Reports "Set color" button builds specs
 *  identically. */
export function ruleToSpec(r: ColorRule): ColorRuleSpec {
  const perNameColor: Record<string, number> = {};
  const perNameOpacity: Record<string, number> = {};
  const filters = r.filters
    .filter((f) => f.mode !== 'multi' || f.value.trim().length > 0)
    .map((f) => {
      if (f.mode === 'multi') {
        const { names, perName, perOpacity } = parseMultiColumn(f.value);
        Object.assign(perNameColor, perName);
        Object.assign(perNameOpacity, perOpacity);
        return { op: f.op, mode: f.mode, value: names, level: f.level };
      }
      return { op: f.op, mode: f.mode, value: f.value, level: f.level };
    });
  return {
    filters,
    colorRGBA8: ruleColorRGBA8(r.color),
    opacityPct: r.opacity === 1 ? null : Math.round(r.opacity * 100),
    ...(Object.keys(perNameColor).length ? { perNameColor } : {}),
    ...(Object.keys(perNameOpacity).length ? { perNameOpacity } : {}),
  };
}

/** The ENABLED rules as worker specs, store scopes resolved to model
 *  indices (a store with nothing loaded scopes to [] — the rule matches
 *  nothing). Shared by the panel's Run and the GUI-less colorRules.apply
 *  API command. */
export async function specsForRules(rules: ColorRule[]): Promise<ColorRuleSpec[]> {
  const active = rules.filter((r) => r.enabled);
  const specs = active.map(ruleToSpec);
  const storeNames = [...new Set(active.map((r) => r.store).filter(Boolean))];
  const idxByStore = new Map(
    await Promise.all(storeNames.map(async (s) => [s, await loadedIndicesForStore(s)] as const)),
  );
  active.forEach((r, i) => {
    if (r.store) {
      specs[i].models = idxByStore.get(r.store) ?? [];
    }
  });
  return specs;
}

/** Who may take the Set Color panel's Run instead of colouring the scene
 *  (animation authoring shows the rules for keying); true = handled. */
let runInterceptor: ((rules: { mode: ColorRulesMode; rules: ColorRule[] }) => boolean) | null = null;

/** Install (or clear) the Run interceptor of the global Set Color panel. */
export function setColorRulesRunInterceptor(
  fn: ((rules: { mode: ColorRulesMode; rules: ColorRule[] }) => boolean) | null,
): void {
  runInterceptor = fn;
}

/** Build a Set Color action set bound to a specific store — the global panel
 *  uses the persisted multiColorState; the "(viewpoint)" panel binds the same
 *  editor to the active viewpoint's own rules. */
export function makeMultiColorActions(store: Store<MultiColorState>) {
  function patchRule(i: number, patch: Partial<ColorRule>) {
    store.set((s) => ({
      rules: s.rules.map((r, k) => (k === i ? { ...r, ...patch } : r)),
    }));
  }

  /** Replace the selection with what `rules` (their enabled ones) match;
   *  `what` ends the console line ("selected N items <what>"). */
  async function selectByRules(rules: ColorRule[], what: string): Promise<void> {
    if (store.get().running) {
      return;
    }
    store.set({ running: true });
    dialogs.loading('Selecting what the rules match…', 'Set Color');
    try {
      const count = await viewerActions.selectByColorRules(await specsForRules(rules));
      consoleActions.log(
        count ? 'info' : 'warn',
        `Set Color → selected ${count} item${count === 1 ? '' : 's'} ${what}`,
      );
    } catch (e) {
      consoleActions.log('error', `Set Color select failed: ${e}`);
      dialogs.error(`Selecting by the color rules failed: ${e}`, 'Set Color');
    } finally {
      dialogs.hideLoading();
      store.set({ running: false });
    }
  }

  return {
    setMode(mode: ColorRulesMode) {
      store.set({ mode });
    },

    /** Replace the whole rule set (a viewpoint's rules returned to the
     *  editor). Nothing runs; the last run's counts and the folds reset. */
    replaceRules(mode: ColorRulesMode, rules: ColorRule[]) {
      store.set({ mode, rules, counts: [], collapsed: [] });
    },

    addRule() {
      store.set((s) => ({ rules: [...s.rules, emptyRule()] }));
    },

    /** Append a ready-made rule at the end (the SQL Table's Add Set Color).
     *  Nothing runs — the rule waits in the panel like one typed there. */
    appendRule(rule: ColorRule) {
      store.set((s) => ({ rules: [...s.rules, rule] }));
    },

    /** Insert a fresh rule directly BEFORE rule i. */
    insertRuleBefore(i: number) {
      store.set((s) => ({
        rules: [...s.rules.slice(0, i), emptyRule(), ...s.rules.slice(i)],
        counts: [...s.counts.slice(0, i), null, ...s.counts.slice(i)],
        collapsed: insertFilterCollapsed(s.collapsed, i),
      }));
    },

    /** Move rule i one step up (-1) or down (+1) in the run order. */
    moveRule(i: number, dir: -1 | 1) {
      store.set((s) => {
        const j = i + dir;
        if (j < 0 || j >= s.rules.length) {
          return {};
        }
        const rules = [...s.rules];
        [rules[i], rules[j]] = [rules[j], rules[i]];
        const counts = [...s.counts];
        [counts[i], counts[j]] = [counts[j] ?? null, counts[i] ?? null];
        return { rules, counts, collapsed: moveFilterCollapsed(s.collapsed, i, dir, s.rules.length) };
      });
    },

    removeRule(i: number) {
      store.set((s) => ({
        rules: s.rules.filter((_, k) => k !== i),
        counts: s.counts.filter((_, k) => k !== i),
        collapsed: removeFilterCollapsed(s.collapsed, i),
      }));
    },

    /** Delete every rule (the run mode is kept). */
    clearRules() {
      store.set({ rules: [], counts: [], collapsed: [] });
    },

    /** Fold / unfold rule i's section (UI only; the flag travels with the rule). */
    toggleCollapsed(i: number) {
      store.set((s) => ({ collapsed: toggleFilterCollapsed(s.collapsed, i) }));
    },

    expandAll() {
      store.set((s) => ({ collapsed: setAllFiltersCollapsed(s.rules.length, false) }));
    },

    collapseAll() {
      store.set((s) => ({ collapsed: setAllFiltersCollapsed(s.rules.length, true) }));
    },

    updateRule: patchRule,

    addFilter(i: number) {
      const rule = store.get().rules[i];
      if (rule) {
        patchRule(i, { filters: [...rule.filters, emptyFilterRow()] });
      }
    },

    removeFilter(i: number, j: number) {
      const rule = store.get().rules[i];
      if (rule) {
        patchRule(i, { filters: rule.filters.filter((_, k) => k !== j) });
      }
    },

    /** Insert a fresh filter row directly BEFORE row j of rule i. */
    insertFilterBefore(i: number, j: number) {
      const rule = store.get().rules[i];
      if (rule) {
        patchRule(i, { filters: [...rule.filters.slice(0, j), emptyFilterRow(), ...rule.filters.slice(j)] });
      }
    },

    /** Move filter row j of rule i one step up (-1) or down (+1) — the rows
     *  run top to bottom, so the order decides what Keep / Remove act on. */
    moveFilter(i: number, j: number, dir: -1 | 1) {
      const rule = store.get().rules[i];
      const k = j + dir;
      if (!rule || k < 0 || k >= rule.filters.length) {
        return;
      }
      const filters = [...rule.filters];
      [filters[j], filters[k]] = [filters[k], filters[j]];
      patchRule(i, { filters });
    },

    /** The "+" on a filter row: put the LAST selected name (the current
     *  selection root — tree click, viewport pick, U / P) into the row:
     *  replaces the text, or in Multi mode appends it as a new line. */
    async insertSelectedName(i: number, j: number) {
      const name = await viewerActions.lastSelectedName();
      if (!name) {
        consoleActions.log('warn', 'Set Color: nothing is selected — select in the tree or the viewport first');
        return;
      }
      const f = store.get().rules[i]?.filters[j];
      if (!f) {
        return;
      }
      const value = f.mode === 'multi' && f.value.trim() ? `${f.value.replace(/\s+$/, '')}\n${name}` : name;
      patchRule(i, { filters: store.get().rules[i].filters.map((x, k) => (k === j ? { ...x, value } : x)) });
    },

    updateFilter(i: number, j: number, patch: Partial<FilterRow>) {
      const rule = store.get().rules[i];
      if (rule) {
        patchRule(i, { filters: rule.filters.map((f, k) => (k === j ? { ...f, ...patch } : f)) });
      }
    },

    toggleRule(i: number) {
      const rule = store.get().rules[i];
      if (rule) {
        patchRule(i, { enabled: !rule.enabled });
      }
    },

    /** Run every enabled rule in order (worker-side). Stores per-rule match
     *  counts (disabled rules show none). Blocks the UI while running. */
    async run() {
      const { rules, mode, running } = store.get();
      const active = rules.filter((r) => r.enabled);
      if (running || active.length === 0) {
        return;
      }
      if (store === multiColorState && runInterceptor?.({ mode, rules: structuredClone(rules) })) {
        return;
      }
      store.set({ running: true });
      dialogs.loading('Applying color rules…', 'Set Color');
      try {
        const specs = await specsForRules(rules);
        const ran = await viewerActions.applyColorRules(specs, mode);
        // map the enabled-only counts back onto the full rule list
        let k = 0;
        const counts = rules.map((r) => (r.enabled ? (ran[k++] ?? null) : null));
        store.set({ counts });
        consoleActions.log(
          'info',
          `Set Color → ${active.length} rule${active.length === 1 ? '' : 's'} run (${mode}); matches: ${ran.join(', ')}`,
        );
      } catch (e) {
        consoleActions.log('error', `Set Color failed: ${e}`);
        dialogs.error(`Running the color rules failed: ${e}`, 'Set Color');
      } finally {
        dialogs.hideLoading();
        store.set({ running: false });
      }
    },

    /** Select every item the enabled rules match — the rules as a search:
     *  nothing is coloured and the run mode plays no part. */
    async select() {
      const { rules } = store.get();
      if (!rules.some((r) => r.enabled)) {
        return;
      }
      await selectByRules(rules, 'the enabled rules match');
    },

    /** Select every item rule `i` alone matches — On or Off, the other rules
     *  play no part. Nothing is coloured. */
    async selectRule(i: number) {
      const rule = store.get().rules[i];
      if (!rule) {
        return;
      }
      await selectByRules([{ ...rule, enabled: true }], `rule #${i + 1} matches`);
    },

    /** Download the whole rule set (mode + rules) as a JSON file. */
    saveToFile() {
      const { mode, rules } = store.get();
      void saveFilesActions.saveText('setColor', JSON.stringify({ version: 1, mode, rules }, null, 2));
    },

    /** Replace the current rule set from a saved JSON file; true when it loaded. */
    loadFromText(text: string): boolean {
      try {
        const data = JSON.parse(text) as { mode?: ColorRulesMode; rules?: unknown };
        const rules = normalizeRules(data.rules);
        if (!rules.length) {
          throw new Error('no rules found in the file');
        }
        store.set({
          mode: data.mode === 'append' || data.mode === 'hide' ? data.mode : 'reset',
          rules,
          counts: [],
          collapsed: [],
        });
        consoleActions.log('info', `Set Color → loaded ${rules.length} rule${rules.length === 1 ? '' : 's'} from file`);
        return true;
      } catch (e) {
        dialogs.error(`Could not load the rules file: ${e}`, 'Set Color');
        return false;
      }
    },
  };
}

export type MultiColorActions = ReturnType<typeof makeMultiColorActions>;

/** The global Set Color panel's actions (persisted multiColorState). */
export const multiColorActions = makeMultiColorActions(multiColorState);
