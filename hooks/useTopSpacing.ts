import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The design's top spacing, enlarged where a notch or the Dynamic Island needs more. */
export const useTopSpacing = (designed: number) => Math.max(designed, useSafeAreaInsets().top + 8);
