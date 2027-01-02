import { useAuth } from "@clerk/expo";
import { useQuery } from "@tanstack/react-query";
import { publicProfileQueries } from "@mobile/lib/queries/publicProfile";

/** 自分のページ。他人のページと同じ API を本人として呼び、実績・視聴履歴・推しを同じ形で受け取る */
export function useMyPage(uid: string | undefined) {
  const { userId } = useAuth();
  return useQuery({
    ...publicProfileQueries.detail.query({ uid: uid ?? "", viewerId: userId }),
    enabled: !!uid,
  });
}
