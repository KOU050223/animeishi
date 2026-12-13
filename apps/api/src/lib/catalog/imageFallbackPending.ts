import type { DrizzleDb } from "@/db/client";
import { worksRepository } from "@/features/works/repository";
import {
  IMAGE_FALLBACK_NONE_RESOLVE_AFTER_MS,
  resolveImagesForWorks,
} from "./imageFallback";
import { runPendingCatalogJob } from "./pendingJob";

export const IMAGE_FALLBACK_ATTEMPT_COOLDOWN_MS = 60 * 60 * 1000;

export function imageFallbackAttemptStaleBefore(now: Date = new Date()): Date {
  return new Date(now.getTime() - IMAGE_FALLBACK_ATTEMPT_COOLDOWN_MS);
}

export function imageFallbackNoneStaleBefore(now: Date = new Date()): Date {
  return new Date(now.getTime() - IMAGE_FALLBACK_NONE_RESOLVE_AFTER_MS);
}

const PENDING_RESOLVE_LIMIT = 40;

export async function resolvePendingImageFallbacks(
  db: DrizzleDb,
  limit = PENDING_RESOLVE_LIMIT,
  options: { malClientId?: string | undefined; fetchImpl?: typeof fetch } = {},
): Promise<number> {
  const repo = worksRepository(db);
  return runPendingCatalogJob({
    eventPrefix: "image_fallback",
    loadTargets: {
      stage: "get_pending_image_fallback_works",
      run: () =>
        repo.getPendingImageFallbackWorks(
          limit,
          imageFallbackAttemptStaleBefore(),
          imageFallbackNoneStaleBefore(),
        ),
    },
    markAttempted: {
      stage: "mark_image_fallback_attempted",
      run: (ids) => repo.markImageFallbackAttempted(ids, new Date()),
    },
    resolve: async (targets) =>
      (
        await resolveImagesForWorks(targets, options.fetchImpl, {
          malClientId: options.malClientId,
        })
      ).map((result) => [result.annictWorkId, result] as const),
    persist: (annictWorkId, result) => {
      if (result.kind === "unknown") return null;
      const resolvedAt = new Date();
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
      return () => repo.updateResolvedImage(annictWorkId, update);
    },
  });
}
