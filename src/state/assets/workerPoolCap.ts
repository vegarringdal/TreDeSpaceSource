/** Hard ceiling for the import cook pool and the load pool (the UI steppers'
 *  historical max; also caps machines that report many cores). */
export const POOL_CEILING = 10;

const FALLBACK_CORES = 4;

/**
 * How many pooled workers this machine should run at once: one fewer than the
 * logical cores (the main thread and the modeldb worker keep one), floored at
 * 1 and capped at POOL_CEILING. Browsers that hide the core count are treated
 * as 4-core. Every pool size — the state defaults, the setters, the steppers'
 * max and the batch runners — goes through this so a host asking for more
 * concurrency than the client has cores cannot push a laptop into a tab OOM.
 */
export function workerPoolCap(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
  return Math.max(1, Math.min(POOL_CEILING, (cores ?? FALLBACK_CORES) - 1));
}

/** Most sub-workers a laser-scan cook fans out to (each holds a batch of
 *  points, about 0.35 GB). */
export const SCAN_WORKER_CEILING = 8;

/** The scan cook's sub-worker limit on this machine (0 workers = the one
 *  coordinator worker does everything, so there is no floor). It is also the
 *  option's default: every core the machine can spare, up to the ceiling. */
export function scanWorkerCap(): number {
  return Math.min(SCAN_WORKER_CEILING, workerPoolCap());
}

/** Most tessellation sub-workers a STEP import fans out to — the option's
 *  range is 0..this on every machine (each keeps its own copy of the file
 *  index, about 0.3 GB per GB of STEP). */
export const STEP_WORKER_CEILING = 5;

/** The STEP import's default sub-worker count: every core this machine can
 *  spare, up to the ceiling. */
export function stepWorkerDefault(): number {
  return Math.min(STEP_WORKER_CEILING, workerPoolCap());
}

/** Most workers a Navisworks import converts on side by side, on any
 *  machine. Each reads the file by range and keeps its own index of it (a few
 *  hundred MB on a large model) next to the model it is cooking. */
export const NWD_WORKER_CEILING = 8;

/** Device memory (GB) the default sets aside per Navisworks worker. */
const NWD_GB_PER_WORKER = 2;

/** The option's default: past 4 workers an import gains little (one large
 *  model that cannot be cut further sets the pace), so 5..8 is a choice. */
const NWD_WORKER_DEFAULT = 4;

/** The memory the browser reports (`navigator.deviceMemory`, Chromium only,
 *  rounded and capped at 8 GB), or undefined. */
function deviceMemoryGb(): number | undefined {
  if (typeof navigator === 'undefined' || !('deviceMemory' in navigator)) {
    return undefined;
  }

  const gb = navigator.deviceMemory;
  return typeof gb === 'number' && gb > 0 ? gb : undefined;
}

/** The Navisworks import's worker limit on this machine — the option's range
 *  is 1..this: never more workers than the cores it can spare, up to the
 *  ceiling. */
export function nwdWorkerCap(): number {
  return Math.min(NWD_WORKER_CEILING, workerPoolCap());
}

/** The Navisworks import's default worker count: NWD_WORKER_DEFAULT, fewer
 *  on a machine with fewer spare cores or less than NWD_GB_PER_WORKER of
 *  reported memory per worker — at least 1. */
export function nwdWorkerDefault(): number {
  const gb = deviceMemoryGb();
  const byMemory = gb === undefined ? NWD_WORKER_DEFAULT : Math.floor(gb / NWD_GB_PER_WORKER);
  return Math.max(1, Math.min(NWD_WORKER_DEFAULT, nwdWorkerCap(), byMemory));
}
