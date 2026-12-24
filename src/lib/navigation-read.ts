// Only for idempotent public SELECTs on the navigation path. PostgREST
// normally resolves aborted requests as an error result instead of throwing.
// Abort the request (including body consumption) before retrying it once.
export async function navigationRead<T extends { error: unknown }>(
  read: (signal: AbortSignal) => PromiseLike<T>,
  timeoutMs = 4500
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const result = await read(controller.signal);
      if (!result.error || !controller.signal.aborted || attempt > 0) return result;
    } catch (error) {
      if (!controller.signal.aborted || attempt > 0) throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}
