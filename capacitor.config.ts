import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.jamify.app",
  appName: "drifie",
  webDir: "dist",
  backgroundColor: "#000000",
  // Dev/LAN builds talk to a plain-HTTP backend (e.g. this PC on home
  // WiFi); production builds with an HTTPS backend work either way.
  server: {
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
