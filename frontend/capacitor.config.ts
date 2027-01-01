import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "local.surya.daypulse",
  appName: "DayPulse Studio",
  webDir: "out",
  server: {
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: "#141210",
  },
  plugins: {
    SystemBars: {
      insetsHandling: "native",
      style: "DARK",
    },
  },
};

export default config;
