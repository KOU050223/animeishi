import type { DrizzleDb } from "@/db/client";
import { worksRepository } from "@/features/works/repository";
import { isD1InternalError, withD1InternalErrorRetry } from "@/lib/d1/retry";
import {
  IMAGE_FALLBACK_NONE_RESOLVE_AFTER_MS,
  resolveImagesForWorks,
} from "./imageFallback";

export const IMAGE_FALLBACK_ATTEMPT_COOLDOWN_MS = 60 * 60 * 1000;

export function imageFallbackAttemptStaleBefore(now: Date = new Date()): Date {
  return new Date(now.getTime() - IMAGE_FALLBACK_ATTEMPT_COOLDOWN_MS);
}

export function imageFallbackNoneStaleBefore(now: Date = new Date()): Date {
  return new Date(now.getTime() - IMAGE_FALLBACK_NONE_RESOLVE_AFTER_MS);
}

const PENDING_RESOLVE_LIMIT = 40;

function warnImageFallbackDeferred(stage: string, err: unknown): void {
  console.error(
    JSON.stringify({
      level: "warn",
      event: "image_fallback_deferred",
      stage,
      error: err instanceof Error ? err.message : String(err),
    }),
  );
}

export async function resolvePendingImageFallbacks(
  db: DrizzleDb,
  limit = PENDING_RESOLVE_LIMIT,
  options: { malClientId?: string | undefined; fetchImpl?: typeof fetch } = {},
): Promise<number> {
  const repo = worksRepository(db);
  let targets: Awaited<ReturnType<typeof repo.getPendingImageFallbackWorks>>;
  try {
    targets = await withD1InternalErrorRetry(() =>
      repo.getPendingImageFallbackWorks(
        limit,
        imageFallbackAttemptStaleBefore(),
        imageFallbackNoneStaleBefore(),
      ),
    );
  } catch (err) {
    if (!isD1InternalError(err)) throw err;
    warnImageFallbackDeferred("get_pending_image_fallback_works", err);
    return 0;
  }
  if (targets.length === 0) return 0;

  try {
    await withD1InternalErrorRetry(() =>
      repo.markImageFallbackAttempted(
        targets.map((t) => t.annictWorkId),
        new Date(),
      ),
    );
  } catch (err) {
    if (!isD1InternalError(err)) throw err;
    warnImageFallbackDeferred("mark_image_fallback_attempted", err);
    return 0;
  }

  let results;
  try {
    results = await resolveImagesForWorks(targets, options.fetchImpl, {
      malClientId: options.malClientId,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "warn",
        event: "image_fallback_resolve_failed",
        count: targets.length,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    return 0;
  }

  const resolvedAt = new Date();
  let persisted = 0;
  for (const result of results) {
    if (result.kind === "unknown") continue;
    const update =
      result.kind === "hit"
        ? {
            resolvedImageUrl: result.resolvedImageUrl,
            imageSource: result.imageSource,
            resolvedAt,
          }
        : {
            resolvedImageUrl: null,
            imageSource: "none" as const,
            resolvedAt,
          };
    try {
      await withD1InternalErrorRetry(() =>
        repo.updateResolvedImage(result.annictWorkId, update),
      );
      persisted++;
    } catch (err) {
      console.error(
        JSON.stringify({
          level: "warn",
          event: "image_fallback_persist_failed",
          annictWorkId: result.annictWorkId,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }
  return persisted;
}
