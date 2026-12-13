import { createOpenApiApp } from "@api/lib/openapi";
import { getHealthRoute } from "./schema";

export type HealthBindings = {
  ENVIRONMENT?: string;
  COMMIT_SHA?: string;
  CF_VERSION_METADATA?: WorkerVersionMetadata;
};

export const health = createOpenApiApp<{
  Bindings: HealthBindings;
}>().openapi(getHealthRoute, (c) => {
  return c.json(
    {
      status: "ok",
      timestamp: new Date().toISOString(),
      environment: c.env.ENVIRONMENT ?? null,
      commitSha: c.env.COMMIT_SHA ?? null,
      versionId: c.env.CF_VERSION_METADATA?.id ?? null,
    },
    200,
  );
});
