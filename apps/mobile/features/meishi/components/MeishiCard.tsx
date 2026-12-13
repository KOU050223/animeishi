import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { MeishiRenderer } from "@mobile/features/meishi/components/MeishiRenderer";
import { resolveMeishiDocument } from "@mobile/features/meishi/templates";
import type {
  MeishiDocument,
  MeishiRenderContext,
} from "@mobile/features/meishi/types";
import { useMeishiRenderContext } from "@mobile/features/meishi/useMeishiRenderContext";

export type MeishiCardProps = {
  username?: string | null | undefined;
  bio?: string | null | undefined;
  favoriteQuote?: string | null | undefined;
  profileImageUrl?: string | null | undefined;
  profileUrl?: string | null | undefined;
  document?: MeishiDocument | null | undefined;
  zoomable?: boolean;
  profileOnly?: boolean;
  hideUnsetFields?: boolean;
};

const MIN_SCALE = 1;
const MAX_SCALE = 4;

function clamp(value: number, min: number, max: number): number {
  "worklet";
  return Math.min(Math.max(value, min), max);
}

export function MeishiCard(props: MeishiCardProps) {
  if (props.profileOnly) return <ProfileOnlyMeishiCard {...props} />;
  return <FullMeishiCard {...props} />;
}

function ProfileOnlyMeishiCard(props: MeishiCardProps) {
  const context: MeishiRenderContext = {
    profile: {
      username: props.username,
      bio: props.bio,
      favoriteQuote: props.favoriteQuote,
      profileImageUrl: props.profileImageUrl,
      profileUrl: props.profileUrl,
    },
  };
  return <MeishiCardView {...props} context={context} />;
}

function FullMeishiCard(props: MeishiCardProps) {
  const context = useMeishiRenderContext({
    username: props.username,
    bio: props.bio,
    favoriteQuote: props.favoriteQuote,
    profileImageUrl: props.profileImageUrl,
    profileUrl: props.profileUrl,
  });
  return <MeishiCardView {...props} context={context} />;
}

function MeishiCardView({
  document,
  zoomable = false,
  hideUnsetFields = false,
  context,
}: MeishiCardProps & { context: MeishiRenderContext }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.set(clamp(savedScale.value * e.scale, MIN_SCALE, MAX_SCALE));
    })
    .onEnd(() => {
      savedScale.set(scale.value);
      if (scale.value <= MIN_SCALE) {
        scale.set(withTiming(MIN_SCALE));
        translateX.set(withTiming(0));
        translateY.set(withTiming(0));
        savedTranslateX.set(0);
        savedTranslateY.set(0);
      }
    });

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (scale.value <= MIN_SCALE) return;
      translateX.set(savedTranslateX.value + e.translationX);
      translateY.set(savedTranslateY.value + e.translationY);
    })
    .onEnd(() => {
      savedTranslateX.set(translateX.value);
      savedTranslateY.set(translateY.value);
    });

  const composed = Gesture.Simultaneous(pinch, pan);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  const doc = resolveMeishiDocument(document);
  const renderContext: MeishiRenderContext = hideUnsetFields
    ? { ...context, hideUnsetFields }
    : context;

  const card = (
    <Animated.View
      style={[
        zoomable ? animatedStyle : undefined,
        {
          width: "100%",
          borderRadius: 16,
          overflow: "hidden",
          boxShadow: "0px 4px 12px rgba(0, 0, 0, 0.15)",
        },
      ]}
    >
      <MeishiRenderer document={doc} context={renderContext} />
    </Animated.View>
  );

  if (!zoomable) return card;

  return (
    <GestureDetector gesture={composed}>
      <View style={{ width: "100%", overflow: "hidden" }}>{card}</View>
    </GestureDetector>
  );
}
