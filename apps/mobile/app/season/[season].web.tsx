import { Component, Suspense, type ErrorInfo, type ReactNode } from "react";
import { useLoaderData, useLocalSearchParams } from "expo-router";
import type {
  GenerateMetadataFunction,
  LoaderFunction,
} from "expo-router/server";
import {
  PublicSeasonScreen,
  type PublicSeasonInitialData,
  type PublicSeasonScreenParams,
} from "@mobile/features/works/screens/PublicSeasonScreen";
import {
  fetchStaticSeasonWorks,
  seasonMetadata,
  staticSeasonParams,
  type PublicSeasonWork,
} from "@mobile/lib/web/seasonStatic";

export type SeasonLoaderData = {
  season: string;
  works: PublicSeasonWork[] | null;
  fetchedAt: number;
};

export function generateStaticParams(): { season: string }[] {
  return staticSeasonParams().map((season) => ({ season }));
}

export const generateMetadata: GenerateMetadataFunction = (
  _request,
  params,
) => {
  const season = typeof params.season === "string" ? params.season : undefined;
  return seasonMetadata(season);
};

export const loader: LoaderFunction<SeasonLoaderData> = async (
  _request,
  params,
) => {
  const season = typeof params.season === "string" ? params.season : "";
  const works = await fetchStaticSeasonWorks(season);
  return {
    season,
    works,
    fetchedAt: Date.now(),
  };
};

function LoadedPublicSeasonScreen({
  params,
}: {
  params: PublicSeasonScreenParams;
}) {
  const data = useLoaderData<typeof loader>();
  const initialData: PublicSeasonInitialData | undefined =
    data?.works && data.season === params.season
      ? {
          season: data.season,
          works: data.works,
          fetchedAt: data.fetchedAt,
        }
      : undefined;
  return <PublicSeasonScreen params={params} initialData={initialData} />;
}

type LoaderBoundaryProps = {
  fallback: ReactNode;
  children: ReactNode;
};

type LoaderBoundaryState = {
  failed: boolean;
};

class SeasonLoaderErrorBoundary extends Component<
  LoaderBoundaryProps,
  LoaderBoundaryState
> {
  state: LoaderBoundaryState = { failed: false };

  static getDerivedStateFromError(): LoaderBoundaryState {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // ビルド時に生成していない過去シーズン等では /_expo/loaders/* が存在せず
    // loader 取得が失敗する。通常のクライアント側取得（fallback）へ切り替える。
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

export default function PublicSeasonWebRoute() {
  const params = useLocalSearchParams<PublicSeasonScreenParams>();
  const fallback = <PublicSeasonScreen params={params} />;
  return (
    <SeasonLoaderErrorBoundary key={params.season ?? ""} fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedPublicSeasonScreen params={params} />
      </Suspense>
    </SeasonLoaderErrorBoundary>
  );
}
