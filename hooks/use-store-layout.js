import { useWindowDimensions } from "react-native";
import { WIDE_BREAKPOINT } from "../constants/store";

/** Screen-size helpers for the store pages. */
export function useStoreLayout() {
  const { width } = useWindowDimensions();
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
