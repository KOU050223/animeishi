import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button, Card, Text } from "@mobile/components/ui";
import type { QrTokenExchange } from "../useQrTokenExchange";

export function QrExchangeConfirmCard({
  username,
  exchange,
  canSendRequest,
}: {
  /** 非公開の相手は名前が分からない */
  username: string | undefined;
  exchange: QrTokenExchange;
  /** 同じ画面にフレンド申請の操作があるか（非公開の相手には出せない） */
  canSendRequest: boolean;
}) {
  const { t } = useTranslation();
  if (exchange.errorMessage) {
    return (
      <Card tone="muted" className="w-full mt-4" testID="qr-exchange-error">
        <Text tone="secondary" className="text-center">
          {t(
            canSendRequest
              ? "{{message}}。フレンド申請を送ってください。"
              : "{{message}}。相手にもう一度 QR を見せてもらってください。",
            {
              message: t(exchange.errorMessage, {
                defaultValue: exchange.errorMessage,
              }),
            },
          )}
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
