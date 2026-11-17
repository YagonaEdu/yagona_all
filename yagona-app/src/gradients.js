// Brand gradients. React Native (New Architecture) and the web both accept a
// CSS `backgroundImage: "linear-gradient(...)"`, so no extra package is needed.
// Only brand colours from theme.js are mixed: navy, blue, teal, violet, amber.

export const gradients = {
  // Lesson card, primary heroes.
  hero: "linear-gradient(135deg, #2D6BEA 0%, #4E5FE4 55%, #7357D9 100%)",
  // Rewards, level and celebration heroes.
  night: "linear-gradient(150deg, #14275E 0%, #26388F 55%, #7357D9 100%)",
  // Streak and fire.
  warm: "linear-gradient(135deg, #F5A524 0%, #E8920C 60%, #E5674D 100%)",
  // Success, mascot body.
  fresh: "linear-gradient(135deg, #2BC4B0 0%, #12998B 50%, #2D6BEA 100%)",
  violet: "linear-gradient(135deg, #9A85F0 0%, #7357D9 100%)",
};

// Icon tiles in vivid mode: one gradient per tone.
export const toneGradients = {
  blue: "linear-gradient(135deg, #5B8FF5 0%, #2D6BEA 100%)",
  teal: "linear-gradient(135deg, #2BC4B0 0%, #12998B 100%)",
  amber: "linear-gradient(135deg, #F5B54A 0%, #E8920C 100%)",
  violet: "linear-gradient(135deg, #9A85F0 0%, #7357D9 100%)",
  red: "linear-gradient(135deg, #F27A7E 0%, #E5484D 100%)",
  gray: "linear-gradient(135deg, #B5C0D6 0%, #8A97B4 100%)",
};

// Soft wash behind the top of a screen.
export function topWash(scheme) {
  return scheme === "dark"
    ? "linear-gradient(180deg, #1C2E6B 0%, rgba(11,19,48,0) 100%)"
    : "linear-gradient(180deg, #DCE7FD 0%, #EEF0FC 45%, rgba(244,246,251,0) 100%)";
}

// Coloured glow under bright cards (RN boxShadow, also works on web).
export function glow(hex, strength = 0.35) {
  const n = parseInt(hex.slice(1), 16);
  const rgb = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  return `0px 10px 24px -6px rgba(${rgb}, ${strength})`;
}
