// app.json holds the whole config; this file is the place for values that must be computed at build time.
// Plain-http traffic to the backend on the LAN (http://<PC IP>:8000) is enabled on Android through the
// expo-build-properties plugin in app.json (android.usesCleartextTraffic) — the app.json "android" block
// itself has no such field in SDK 58. Expo Go on iPhone and Android needs no extra setting for this.
module.exports = ({ config }) => config;
