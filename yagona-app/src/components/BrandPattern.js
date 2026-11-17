// The Yagona brand ornament: the eight-point girih star of the logo, drawn as
// thin teal lines, and the navy-to-blue gradient used behind brand headers.
// Shared by the login screen and the owner's cabinet.
import { View } from "react-native";
import Svg, { Circle, Polygon } from "react-native-svg";

// Navy into the logo's blue: the only gradient the owner's cabinet uses.
export const BRAND_GRADIENT = "linear-gradient(155deg, #14275E 0%, #1B3478 55%, #2459C9 100%)";

// The eight-point girih star from the Yagona logo: 16 points alternating
// between the outer and inner radius.
function starPoints(cx, cy, outer, inner) {
  return Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    const a = (Math.PI / 8) * i - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

// A small solid girih star: the brand's bullet, used before section titles
// and as the "now" marker. Replaces generic dots and sparkles.
export function GirihStar({ size = 10, color = "#12998B", style }) {
  const c = size / 2;
  return (
    <View pointerEvents="none" style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Polygon points={starPoints(c, c, c, c * 0.62)} fill={color} />
      </Svg>
    </View>
  );
}

// A row of girih stars, like the border of a suzani or a tile frieze.
// Sits along the bottom edge of brand cards. `width` is the row length.
export function GirihBand({ width = 360, height = 14, color = "rgba(43,196,176,0.35)", style }) {
  const step = height * 1.6;
  const count = Math.ceil(width / step) + 1;
  const c = height / 2;
  return (
    <View pointerEvents="none" style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {Array.from({ length: count }, (_, i) => (
          <Polygon
            key={i}
            points={starPoints(c + i * step, c, c * 0.95, c * 0.6)}
            fill="none"
            stroke={color}
            strokeWidth={1.2}
          />
        ))}
      </Svg>
    </View>
  );
}

// Empty-state ornament: an outlined girih star with an icon in the middle.
// Calmer and more "ours" than a floating sparkles tile.
export function GirihMedallion({ size = 88, color = "#12998B", fill = "rgba(18,153,139,0.08)", children }) {
  const c = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: "absolute" }}>
        <Polygon points={starPoints(c, c, c * 0.98, c * 0.72)} fill={fill} stroke={color} strokeOpacity={0.45} strokeWidth={1.4} />
        <Polygon points={starPoints(c, c, c * 0.66, c * 0.48)} fill="none" stroke={color} strokeOpacity={0.3} strokeWidth={1.2} />
      </Svg>
      {children}
    </View>
  );
}

// Thin teal ornament in the logo's style, laid behind brand headers.
export function BrandPattern({ size = 220, opacity = 0.28, style }) {
  const stroke = `rgba(43,196,176,${opacity})`;
  const c = size / 2;
  return (
    <View pointerEvents="none" style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Polygon points={starPoints(c, c, c * 0.92, c * 0.62)} fill="none" stroke={stroke} strokeWidth={1.5} />
        <Polygon points={starPoints(c, c, c * 0.58, c * 0.38)} fill="none" stroke={stroke} strokeWidth={1.5} />
        <Circle cx={c} cy={c} r={c * 0.16} fill={stroke} />
      </Svg>
    </View>
  );
}
