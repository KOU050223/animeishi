import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { workQueries } from "@mobile/lib/queries/works";

export type { WorkCandidate } from "@mobile/lib/queries/works";

export function useWorkCandidates(title: string) {
  const { isSignedIn } = useAuth();
  const normalizedTitle = title.trim();

  return useQuery({
    ...workQueries.candidates.query({ title: normalizedTitle }),
    enabled: !!isSignedIn,
  });
}
