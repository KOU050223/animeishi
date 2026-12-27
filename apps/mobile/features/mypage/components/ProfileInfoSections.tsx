import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { PublicProfile } from "@mobile/features/user/publicProfile";
import type { SectionVisibility } from "../visibility";
import { ProfileSection } from "./ProfileSection";
import {
  EarnedAchievementsBody,
  OshiBody,
  WatchHistoryBody,
} from "./SectionBodies";

type OwnVisibility = {
  achievements: SectionVisibility;
  watchHistory: SectionVisibility;
  oshi: SectionVisibility;
};

/** 実績・視聴履歴・推し。自分のページと他人のページで同じ並びで出す */
export function ProfileInfoSections({
  profile,
  own,
  achievementsBody,
  achievementsAction,
}: {
  profile: Pick<
    PublicProfile,
    "sections" | "achievements" | "watchSummary" | "favorites"
  >;
  /** 本人が見ているときだけ渡す */
  own?: OwnVisibility | undefined;
  /** 本人のページでは進み具合つきの実績カードに差し替える */
  achievementsBody?: ReactNode;
  achievementsAction?: ReactNode;
}) {
  const { t } = useTranslation();
  const { sections } = profile;
  return (
    <>
      <ProfileSection
        title={t("実績")}
        access={sections.achievements}
        ownVisibility={own?.achievements}
        action={achievementsAction}
        testID="profile-section-achievements"
      >
        {achievementsBody ?? (
          <EarnedAchievementsBody achievements={profile.achievements ?? []} />
        )}
      </ProfileSection>
      <ProfileSection
        title={t("視聴履歴")}
        access={sections.watchHistory}
        ownVisibility={own?.watchHistory}
        testID="profile-section-watch-history"
      >
        <WatchHistoryBody summary={profile.watchSummary} />
      </ProfileSection>
      <ProfileSection
        title={t("推し")}
        access={sections.oshi}
        ownVisibility={own?.oshi}
        testID="profile-section-oshi"
      >
        <OshiBody favorites={profile.favorites ?? { count: 0, titles: [] }} />
      </ProfileSection>
    </>
  );
}
