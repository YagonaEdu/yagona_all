// app.json holds the static config; this file computes what depends on the build.
// Plain-http traffic (Android cleartext) is allowed only for development and
// sideload/preview builds. Any other profile (production) keeps it off.
const CLEARTEXT_PROFILES = ["development", "preview", "sideload"];

module.exports = ({ config }) => {
  const profile = process.env.APP_VARIANT || process.env.EAS_BUILD_PROFILE || "development";
  const cleartext = CLEARTEXT_PROFILES.includes(profile);
  const plugins = (config.plugins || []).map((plugin) =>
    Array.isArray(plugin) && plugin[0] === "expo-build-properties"
      ? [plugin[0], { ...plugin[1], android: { ...plugin[1]?.android, usesCleartextTraffic: cleartext } }]
      : plugin,
  );
  return { ...config, plugins };
};
