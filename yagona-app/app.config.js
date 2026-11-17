// app.json holds the release config. Plain-http traffic (a backend on the LAN) is allowed only
// for development builds: APP_VARIANT=development npx expo run:android
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== "development") return config;
  return {
    ...config,
    android: { ...config.android, usesCleartextTraffic: true },
  };
};
