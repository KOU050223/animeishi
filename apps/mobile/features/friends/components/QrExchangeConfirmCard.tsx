import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button, Card, Text } from "@mobile/components/ui";
import type { QrTokenExchange } from "../useQrTokenExchange";

export function QrExchangeConfirmCard({
  username,
  exchange,
}: {
  /** 非公開の相手は名前が分からない */
  username: string | undefined;
  exchange: QrTokenExchange;
}) {
  const { t } = useTranslation();
  if (exchange.errorMessage) {
    return (
      <Card tone="muted" className="w-full mt-4" testID="qr-exchange-error">
        <Text tone="secondary" className="text-center">
          {t("{{message}}。フレンド申請を送ってください。", {
            message: exchange.errorMessage,
          })}
        </Text>
      </Card>
    );
  }
  if (!exchange.canConfirm) return null;
  return (
    <Card tone="primary" className="w-full mt-4" testID="qr-exchange-confirm">
      <View className="gap-3">
        <Text variant="headline" className="text-center">
          {username
            ? t("{{name}}さんと名刺を交換しますか？", { name: username })
            : t("この人と名刺を交換しますか？")}
        </Text>
        <Button
          label={t("交換する")}
          icon="swap-horizontal"
          loading={exchange.isExchanging}
          onPress={exchange.confirm}
          testID="qr-exchange-confirm-button"
        />
      </View>
    </Card>
  );
}
