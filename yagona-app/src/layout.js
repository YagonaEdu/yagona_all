// App-wide responsive rules, shared by the student, teacher and owner cabinets.
//
//  - Content sits in one centred column that never grows wider than
//    MAX_CONTENT (comfortable line length on tablets and foldables).
//  - Side padding grows with the screen: 16 on small phones, 20 on phones,
//    32 on tablets.
//  - Forms and bottom sheets are narrower still (MAX_FORM / MAX_SHEET).
//  - Touch targets are at least MIN_TOUCH (Apple HIG 44pt; Material 48dp is
//    reached with hitSlop).
import { useWindowDimensions } from "react-native";

export const MAX_CONTENT = 760;
export const MAX_FORM = 560;
export const MAX_SHEET = 600;
export const MAX_TABBAR = 560;
export const MIN_TOUCH = 44;

export const BREAKPOINTS = { compact: 360, tablet: 600, wide: 700 };

// Plain style to spread into a ScrollView's contentContainerStyle (or any wrapper).
export const COLUMN = { width: "100%", maxWidth: MAX_CONTENT, alignSelf: "center" };

export function gutterFor(width) {
  if (width < BREAKPOINTS.compact) return 16;
  if (width >= BREAKPOINTS.tablet) return 32;
  return 20;
}

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const compact = width < BREAKPOINTS.compact; // small Android phones, iPhone SE (1st gen)
  const tablet = Math.min(width, height) >= BREAKPOINTS.tablet;
  const wide = width >= BREAKPOINTS.wide; // room for two columns
  const landscape = width > height;
  const gutter = gutterFor(width);
  return {
    width,
    height,
    compact,
    tablet,
    wide,
    landscape,
    gutter,
    // Number of columns for card grids.
    columns: width >= 1000 ? 3 : wide ? 2 : 1,
    column: { ...COLUMN, paddingHorizontal: gutter },
  };
}
