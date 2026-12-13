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
  // recordId が無いときは「いちばん新しい記録」を書き換える。取得中は一覧が
  // 交換前のままで、ひとつ前の記録を上書きしてしまうので保存させない。
  const latestRecordUnsettled = recordId == null && records.isFetching;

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
      saving={update.isPending || latestRecordUnsettled}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
}
