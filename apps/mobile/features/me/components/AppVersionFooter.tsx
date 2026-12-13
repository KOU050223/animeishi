import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { resolveEnvironment } from "@animeishi/observability";
import { getAppInfo } from "@mobile/lib/appInfo";
import { useApiVersion } from "@mobile/features/health/useApiVersion";

const SHORT_SHA_LENGTH = 7;

export function AppVersionFooter() {
  const { t } = useTranslation();
  const appInfo = getAppInfo();

  const version = appInfo.buildVersion
    ? `${appInfo.appVersion} (${appInfo.buildVersion})`
    : appInfo.appVersion;

  return (
    <View className="mt-10 items-center gap-1 px-4" testID="app-version-footer">
      <Text className="text-xs text-muted">
        {t("アプリバージョン: {{version}}", { version })}
      </Text>
      {resolveEnvironment(appInfo.environment) !== "production" ? (
        <DevInfoRows />
      ) : null}
    </View>
  );
}

function DevInfoRows() {
  const { t } = useTranslation();
  const appInfo = getAppInfo();
  const apiHealth = useApiVersion();

  const health = apiHealth.data;
  const apiVersion =
    (health?.commitSha ?? health?.versionId)?.slice(0, SHORT_SHA_LENGTH) ??
    null;

  return (
    <>
      {appInfo.environment ? (
        <Text className="text-xs text-muted">
          {t("環境: {{environment}}", { environment: appInfo.environment })}
        </Text>
      ) : null}
      {appInfo.updateId ? (
        <Text className="text-xs text-muted">
          {t("更新 ID: {{updateId}}", { updateId: appInfo.updateId })}
        </Text>
      ) : null}
      {appInfo.commitSha ? (
        <Text className="text-xs text-muted">
          {t("コミット: {{commitSha}}", {
            commitSha: appInfo.commitSha.slice(0, SHORT_SHA_LENGTH),
          })}
        </Text>
      ) : null}
      {apiHealth.isError ? (
        <Text className="text-xs text-muted">{t("API: 取得失敗")}</Text>
      ) : apiVersion ? (
        <Text className="text-xs text-muted">
          {t("API: {{apiVersion}}", {
            apiVersion: health?.environment
              ? `${apiVersion} (${health.environment})`
              : apiVersion,
          })}
        </Text>
      ) : null}
    </>
  );
}
