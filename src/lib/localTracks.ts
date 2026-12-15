import type { Track } from "./types";

// Bundled in-app song(s): the MP3 lives in public/custom/ so Vite
// copies it into dist for both the web build, the Android APK and
// the iOS IPA. It plays offline with no server and no network.
export const LOCAL_TRACKS: Track[] = [
  {
    id: "local-cheema-y-leak",
    source: "local",
    title: "CHEEMA Y LEAK SONG",
    artist: "Cheema Y",
    durationSec: 90,
    thumbnail: "/custom/cheema-y-leak-cover.jpg",
    streamUrl: "/custom/cheema-y-leak-song.mp3",
  },
];
