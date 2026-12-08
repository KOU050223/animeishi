export function isD1InternalError(err: unknown): boolean {
  for (let cur: unknown = err; cur instanceof Error; cur = cur.cause) {
    if (/d1_error:?\s*internal error/i.test(cur.message)) return true;
  }
  return false;
}

export async function withD1InternalErrorRetry<T>(
  task: () => Promise<T>,
): Promise<T> {
  try {
    return await task();
  } catch (err) {
    if (!isD1InternalError(err)) throw err;
    return task();
  }
}
