export const init = jest.fn();
export const captureException = jest.fn();
export const nativeCrash = jest.fn();
export const flush = jest.fn(async () => true);
export const logger = {
  trace: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  fatal: jest.fn(),
};
export const wrap = <T>(component: T): T => component;
export const withScope = (
  callback: (scope: {
    setTag: (key: string, value: string) => void;
    setContext: (key: string, context: Record<string, unknown>) => void;
  }) => void,
): void =>
  callback({
    setTag: () => {},
    setContext: () => {},
  });
export const getGlobalScope = () => ({
  setTag: () => {},
  setContext: () => {},
});
