/**
 * Yield control back to the event loop so pending HTTP requests, timers and
 * socket callbacks can run between chunks of CPU/DB-heavy work.
 *
 * Awaiting an already-resolved promise only drains microtasks; setImmediate
 * gives the event loop a chance to process I/O.
 */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Default number of rows/operations handled per batched transaction. */
export const DB_WRITE_BATCH_SIZE = 100;
