// A converter worker's death, as a rejection its caller can race the call
// against: a wasm trap or an out-of-memory kill ends the worker without
// rejecting the Comlink call itself, which would then hang for good.
import { describeConverterFailure } from './converterFailure';

/** Rejects when `worker` dies under a call, with a message that tells a
 *  crash from a file that was too large. Never resolves. */
export function watchConverterWorker(worker: Worker, file: File, converter: string): Promise<never> {
  return new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => {
      const error = new Error(e.message || `${converter} converter worker crashed`);
      const msg = describeConverterFailure({ error, converter, sourceName: file.name, sourceBytes: file.size });
      reject(msg ? new Error(msg) : error);
    });
  });
}
