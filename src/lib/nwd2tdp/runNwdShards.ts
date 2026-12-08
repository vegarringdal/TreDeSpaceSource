// Run a Navisworks conversion over several workers at once: each converts the
// same file (read by range, never copied) and cooks its shard of the models
// into the shared OPFS temp folder. The cook is most of an import's time and
// every model cooks on its own, so the shards run side by side; and each
// worker holds only its own models' memory. A file the converter cannot split
// is converted by the first worker alone — the others return at once.
import * as Comlink from 'comlink';
import { spawnComlinkWorkers } from '../worker/spawnComlinkWorker';
import { watchConverterWorker } from '../worker/watchConverterWorker';
import type { Nwd2TdpApi, NwdOptions, NwdOutput } from './nwd2tdpWorker';
import { mergeNwdOutputs } from './nwdShards';

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

type ErrorResult = Readonly<{ err: unknown; msg: string }>;
type Result<T> = Readonly<{ data?: T; error?: ErrorResult }>;

// -----------------------------------------------------------------------------
// Helper functions
// -----------------------------------------------------------------------------

function createWorker(): Worker {
  return new Worker(new URL('./nwd2tdpWorker.ts', import.meta.url), { type: 'module' });
}

function errorResult(err: unknown): ErrorResult {
  return { err, msg: err instanceof Error ? err.message : String(err) };
}

/**
 * Convert + cook `file` into OPFS temp/nwd-import/ over `workers` workers
 * (at least 1). `onProgress` gets the number of models cooked so far, over
 * all workers. Every worker is terminated before this returns — its memory
 * is gone before the caller reads the files back.
 */
export async function runNwdShards(
  file: File,
  opts: NwdOptions,
  workers: number,
  onProgress: (outputs: number) => void,
): Promise<Result<NwdOutput>> {
  const count = Math.max(1, Math.floor(workers));
  const spawned = await spawnComlinkWorkers<Nwd2TdpApi>(count, createWorker, 'nwd2tdp');
  if (!spawned.data) {
    return { error: spawned.error ?? errorResult(new Error('nwd2tdp workers did not start')) };
  }

  const slots = spawned.data;
  const cooked = new Array<number>(count).fill(0);
  const reportFrom = (index: number) =>
    Comlink.proxy((n: number) => {
      cooked[index] = n;
      onProgress(cooked.reduce((a, b) => a + b, 0));
    });
  try {
    const outputs = await Promise.all(
      slots.map(async ({ worker, api }, index) => {
        try {
          // a wasm trap kills the worker without rejecting the Comlink call — race it
          return await Promise.race([
            api.convert(file, file.name, opts, { index, count }, reportFrom(index)),
            watchConverterWorker(worker, file, 'Navisworks'),
          ]);
        } finally {
          // wasm memory never shrinks: a worker that is done (or found nothing
          // to do) gives it back now, not when the slowest worker finishes
          worker.terminate();
        }
      }),
    );
    return { data: mergeNwdOutputs(outputs) };
  } catch (err) {
    return { error: errorResult(err) };
  } finally {
    for (const { worker } of slots) {
      worker.terminate();
    }
  }
}
