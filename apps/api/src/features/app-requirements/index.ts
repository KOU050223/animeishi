import { createOpenApiApp } from "@api/lib/openapi";
import { getAppRequirementsRoute } from "./schema";

export type AppRequirementsBindings = {
  MIN_APP_VERSION?: string;
};

const SEMVER = /^\d+\.\d+\.\d+$/;

function parseMinAppVersion(raw: string | undefined): string | null {
  const value = raw?.trim();
  return value && SEMVER.test(value) ? value : null;
}

export const appRequirements = createOpenApiApp<{
  Bindings: AppRequirementsBindings;
}>().openapi(getAppRequirementsRoute, (c) =>
  c.json({ minAppVersion: parseMinAppVersion(c.env.MIN_APP_VERSION) }, 200),
);
