// Bounds concurrent argon2 work (CPU and memory) for the whole process, whoever asks for it.
const MAX_CONCURRENT = 4;
let running = 0;

export const BUSY = Symbol("busy");

// Refuses at once instead of queueing: a flood must not pile up waiting requests.
export async function withHashSlot<T>(task: () => Promise<T>): Promise<T | typeof BUSY> {
  if (running >= MAX_CONCURRENT) return BUSY;
  running++;
  try {
    return await task();
  } finally {
    running--;
  }
}
