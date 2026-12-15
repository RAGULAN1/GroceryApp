import { useSyncExternalStore } from "react";
import { useWindowDimensions } from "react-native";
import { WIDE_BREAKPOINT } from "../constants/store";

const noSubscribe = () => () => {};

/**
 * false while React is taking over the ready-made HTML page (hydration), true after.
 * The HTML pages are built without knowing the screen size, so the first draw in the
 * browser must look the same as the built page; right after, the real size is used.
 * (Fixes the "React #418 / hydration mismatch" warning on every page.)
 */
export function useHydrated() {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/** Screen-size helpers for the store pages. */
export function useStoreLayout() {
  const dims = useWindowDimensions();
  const hydrated = useHydrated();
  const width = hydrated ? dims.width : 0; // 0 = same as when the HTML pages are built
  return {
    width,
    isWide: width >= WIDE_BREAKPOINT,
    isTablet: width >= 600,
  };
}

/** Number of product columns that fit in a container of the given width. */
export function columnsFor(containerWidth) {
  if (containerWidth >= 700) return 4; // at most 4 per row (shop owner's choice)
  if (containerWidth >= 560) return 3;
  return 2;
}
