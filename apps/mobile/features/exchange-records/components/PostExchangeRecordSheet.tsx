import { alert } from "@mobile/lib/dialog";
import { useTranslation } from "react-i18next";
import {
  useExchangeRecordsForFriend,
  useUpdateExchangeRecord,
  type ExchangeRecordUpdate,
} from "@mobile/features/exchange-records/useExchangeRecords";
import { ExchangeRecordSheet } from "./ExchangeRecordSheet";

export function PostExchangeRecordSheet({
  uid,
  recordId,
  onClose,
}: {
  uid: string;
  recordId?: number | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const records = useExchangeRecordsForFriend(uid);
  const update = useUpdateExchangeRecord();
  const target =
    recordId != null
      ? records.data.find((r) => r.id === recordId)
      : records.data[0];

  function onSubmit(input: ExchangeRecordUpdate) {
    if (!target) return;
    update.mutate(
      { recordId: target.id, update: input },
      {
        onSuccess: onClose,
        onError: () =>
          alert(
            t("交換記録を保存できませんでした"),
            t("交換記録の保存に失敗しました"),
            { okLabel: "OK" },
          ),
      },
    );
  }

  if (!target) return null;

  return (
    <ExchangeRecordSheet
      visible
      initialPlaceName={target.placeName}
      initialEventName={target.eventName}
      saving={update.isPending || records.isFetching}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
}
