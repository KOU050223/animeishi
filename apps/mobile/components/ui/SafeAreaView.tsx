import { styled } from "react-native-css";
import { SafeAreaView as RNSafeAreaView } from "react-native-safe-area-context";

/**
 * className を受け付ける SafeAreaView。
 *
 * react-native-css 4 の Metro resolver は SafeAreaView にも className を
 * 適用するが、react-native-safe-area-context の型には className が無い。
 * 呼び出し側で型安全に className を渡せるよう styled() に通す。
 */
export const SafeAreaView = styled(RNSafeAreaView);
