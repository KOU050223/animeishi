import {
  useCallback,
  useEffect,
  useMemo,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MeishiCard } from "@mobile/features/meishi/components/MeishiCard";
import {
  ExchangeResultLayer,
  type ExchangeResult,
} from "@mobile/features/friends/components/ExchangeResultLayer";
import { ApiRequestError } from "@mobile/lib/apiError";
import { alert } from "@mobile/lib/dialog";
import { enqueueExchange } from "@mobile/features/friends/exchangeQueue";
import { haptics } from "@mobile/lib/haptics";
import { useMeishiLibrary } from "@mobile/features/meishi/useMeishiLibrary";
import {
  approachProgress,
  selectTapPeers,
  selectTargetPeer,
  useNearbyExchangeSession,
} from "@mobile/features/friends/nearbyExchange";
import type { NearbySessionState } from "@mobile/features/friends/nearbyExchange/exchangeSession";
import {
  parseQrPayload,
  type QrPayload,
} from "@mobile/features/friends/qrParser";
import { useExchangeQrValue } from "@mobile/features/friends/useExchangeQrValue";
import { useAddFriend } from "@mobile/features/friends/useFriends";
import { useProfile } from "@mobile/features/me/useProfile";
import { NearbyExchangeStage, type StagePhase } from "./NearbyExchangeStage";
import { NearbyFallback } from "./NearbyFallback";
import { nearbyHint } from "./nearbyHint";
import { NearbyRequestCard, NearbyTapList } from "./NearbyTapList";
import {
  NearbyHintPanel,
  NearbyNotices,
  ShowQrLink,
  TapModeBanner,
} from "./NearbyPanels";

const FAILURE_NOTICE_MS = 4000;

type Registration =
  | { raw: string; status: "done"; result: ExchangeResult }
  | { raw: string; status: "failed" };

function parseIncoming(raw: string | null): QrPayload | null {
  if (raw == null) return null;
  const payload = parseQrPayload(raw);
  if (!payload || (!payload.qrToken && !payload.offlineToken)) return null;
  return payload;
}

export function NearbyExchangeView({ onShowQr }: { onShowQr: () => void }) {
  const { t } = useTranslation();
  const isFocused = useIsFocused();
  const { data: profile } = useProfile();
  const { qrValue, nearbyPayload, shareUrl } = useExchangeQrValue();
  const { defaultCard } = useMeishiLibrary();
  const displayName = profile?.username?.trim() || t("名もなきユーザー");

  const {
    state,
    finish,
    failureCount,
    requestExchange,
    cancelRequest,
    respond,
  } = useNearbyExchangeSession({
    enabled: isFocused && nearbyPayload != null,
    displayName,
    myPayload: nearbyPayload,
  });

  const exchange = state.exchange;
  const swapping = exchange.kind === "swapping";
  const receivedRaw = swapping ? exchange.received : null;
  const incoming = useMemo(() => parseIncoming(receivedRaw), [receivedRaw]);
  const { registration, resetRegistration } = useRegisterIncoming({
    receivedRaw,
    incoming,
    onInvalid: () => finish(false),
  });
  const [landed, setLanded] = useState(false);

  const resetExchange = useCallback(
    (exchanged: boolean) => {
      resetRegistration();
      setLanded(false);
      finish(exchanged);
    },
    [finish, resetRegistration],
  );

  const onLanded = () => {
    haptics.success();
    setLanded(true);
  };

  const [prevSwapping, setPrevSwapping] = useState(swapping);
  if (prevSwapping !== swapping) {
    setPrevSwapping(swapping);
    if (!swapping) setLanded(false);
  }

  const registrationFailed = landed && registration?.status === "failed";
  useEffect(() => {
    if (!registrationFailed) return;
    alert(t("追加できませんでした"), t("フレンド追加に失敗しました"), {
      okLabel: "OK",
      onClose: () => resetExchange(false),
    });
  }, [registrationFailed, resetExchange, t]);

  const showFailureNotice = useTimedNotice(failureCount);
  const showOutcomeNotice = useTimedNotice(state.lastOutcome?.id ?? 0);

  if (qrValue == null || shareUrl == null) {
    return (
      <View className="flex-1 items-center justify-center px-8">
        <Text className="text-center text-muted">
          {t("QR コードを表示するにはサインインしてください")}
        </Text>
      </View>
    );
  }

  if (state.status !== "active") {
    return (
      <NearbyFallback
        reason={state.status}
        qrValue={qrValue}
        username={profile?.username ?? ""}
        onShowQr={onShowQr}
      />
    );
  }

  return (
    <NearbyActiveView
      state={state}
      incoming={incoming}
      landed={landed}
      registration={registration}
      myCard=<MeishiCard
        username={profile?.username}
        bio={profile?.bio}
        favoriteQuote={profile?.favoriteQuote}
        profileImageUrl={profile?.profileImageUrl}
        profileUrl={shareUrl}
        document={defaultCard?.document ?? null}
      />
      showFailureNotice={showFailureNotice}
      showOutcomeNotice={showOutcomeNotice}
      onLanded={onLanded}
      onRequest={requestExchange}
      onCancelRequest={cancelRequest}
      onRespond={respond}
      onDone={() => resetExchange(true)}
      onShowQr={onShowQr}
    />
  );
}

type SessionControls = ReturnType<typeof useNearbyExchangeSession>;

function NearbyActiveView({
  state,
  incoming,
  landed,
  registration,
  myCard,
  showFailureNotice,
  showOutcomeNotice,
  onLanded,
  onRequest,
  onCancelRequest,
  onRespond,
  onDone,
  onShowQr,
}: {
  state: NearbySessionState;
  incoming: QrPayload | null;
  landed: boolean;
  registration: Registration | null;
  myCard: ReactElement;
  showFailureNotice: boolean;
  showOutcomeNotice: boolean;
  onLanded: () => void;
  onRequest: SessionControls["requestExchange"];
  onCancelRequest: SessionControls["cancelRequest"];
  onRespond: SessionControls["respond"];
  onDone: () => void;
  onShowQr: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const swapping = state.exchange.kind === "swapping";
  const {
    target,
    tapPeers,
    phase,
    incomingPeer,
    peerName,
    title,
    subtitle,
    result,
  } = deriveActiveView(t, state, { incoming, landed, registration });
  const showTapList = !swapping && tapPeers.length > 0;

  return (
    <View className="flex-1" testID="nearby-exchange-view">
      {!state.selfUwb ? <TapModeBanner /> : null}
      <NearbyExchangeStage
        phase={phase}
        progress={swapping ? 1 : approachProgress(target?.meters ?? null)}
        received={incoming != null}
        peerName={peerName}
        onLanded={onLanded}
        compact={showTapList}
        myCard={myCard}
      />
      <NearbyHintPanel
        title={title}
        subtitle={subtitle}
        landed={landed}
        bottom={insets.bottom + 72}
      >
        {showTapList ? (
          <View className="mt-3 self-stretch">
            <NearbyTapList
              peers={tapPeers}
              request={state.request}
              disabled={swapping}
              onRequest={onRequest}
              onCancel={onCancelRequest}
            />
          </View>
        ) : null}
        <NearbyNotices
          outcome={showOutcomeNotice && !swapping ? state.lastOutcome : null}
          failed={showFailureNotice && !swapping}
        />
      </NearbyHintPanel>
      <ShowQrLink
        bottom={insets.bottom + 24}
        disabled={swapping}
        onPress={onShowQr}
      />
      {incomingPeer ? (
        <NearbyRequestCard
          name={incomingPeer.displayName}
          onAccept={() => onRespond(true)}
          onDecline={() => onRespond(false)}
        />
      ) : null}
      {result ? (
        <ExchangeResultLayer
          key={`${result.kind}-${result.uid}`}
          result={result}
          onDone={onDone}
          onShowMyQr={onShowQr}
        />
      ) : null}
    </View>
  );
}

function deriveActiveView(
  t: TFunction,
  state: NearbySessionState,
  {
    incoming,
    landed,
    registration,
  }: {
    incoming: QrPayload | null;
    landed: boolean;
    registration: Registration | null;
  },
) {
  const exchange = state.exchange;
  const swapping = exchange.kind === "swapping";
  const target = selectTargetPeer(state);
  const tapPeers = selectTapPeers(state);
  const phase: StagePhase = swapping ? "swap" : target ? "found" : "search";
  const incomingPeer =
    state.request.kind === "incoming" && !swapping
      ? state.peers[state.request.peerId]
      : undefined;
  const peerName = swapping
    ? exchange.displayName || incoming?.miniMeishi?.username || ""
    : (target?.displayName ?? "");
  const { title, subtitle } = nearbyHint(t, {
    phase,
    peerName,
    meters: target?.meters ?? null,
    received: incoming != null,
    landed,
    registering: registration == null,
    tapPeersOnly: tapPeers.length > 0,
  });
  const result =
    landed && registration?.status === "done" ? registration.result : null;
  return {
    target,
    tapPeers,
    phase,
    incomingPeer,
    peerName,
    title,
    subtitle,
    result,
  };
}

function useRegisterIncoming({
  receivedRaw,
  incoming,
  onInvalid,
}: {
  receivedRaw: string | null;
  incoming: QrPayload | null;
  onInvalid: () => void;
}) {
  const { t } = useTranslation();
  const addFriend = useAddFriend();
  const [stored, setStored] = useState<Registration | null>(null);
  const handledRaw = useRef<string | null>(null);

  const register = useEffectEvent((raw: string, payload: QrPayload | null) => {
    if (!payload) {
      alert(
        t("交換できませんでした"),
        t("相手のアプリを最新にしてから、もう一度近づけてください"),
        { okLabel: "OK", onClose: onInvalid },
      );
      return;
    }
    const { userId, qrToken, offlineToken, miniMeishi } = payload;
    addFriend.mutate(
      { friendId: userId, qrToken, offlineToken },
      {
        onSuccess: (result) =>
          setStored({
            raw,
            status: "done",
            result: {
              kind: "success",
              uid: userId,
              meetingCount: result.meetingCount,
              recordId: result.recordId,
            },
          }),
        onError: (e) => {
          if (e instanceof ApiRequestError) {
            setStored({ raw, status: "failed" });
            return;
          }
          void enqueueExchange({
            friendId: userId,
            qrToken,
            offlineToken,
            miniMeishi,
          })
            .then(() =>
              setStored({
                raw,
                status: "done",
                result: { kind: "queued", uid: userId, miniMeishi },
              }),
            )
            .catch(() => setStored({ raw, status: "failed" }));
        },
      },
    );
  });

  useEffect(() => {
    if (receivedRaw == null) {
      handledRaw.current = null;
      return;
    }
    if (handledRaw.current === receivedRaw) return;
    handledRaw.current = receivedRaw;
    register(receivedRaw, incoming);
  }, [receivedRaw, incoming]);

  const registration =
    stored != null && stored.raw === receivedRaw ? stored : null;
  const resetRegistration = useCallback(() => setStored(null), []);
  return { registration, resetRegistration };
}

function useTimedNotice(key: number): boolean {
  const [dismissedKey, setDismissedKey] = useState(0);
  const show = key > dismissedKey;
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => setDismissedKey(key), FAILURE_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [show, key]);
  return show;
}
