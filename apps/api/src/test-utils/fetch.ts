export function requestUrl(input: RequestInfo | URL): string;
export function requestUrl(
  input: RequestInfo | URL | undefined,
): string | undefined;
export function requestUrl(
  input: RequestInfo | URL | undefined,
): string | undefined {
  if (typeof input === "string") return input;
  return input instanceof Request ? input.url : input?.toString();
}
