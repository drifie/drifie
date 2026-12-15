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
    // From the lyric-video screen recording the user sent
    // (2026-12-16): the Gurmukhi captions as-is, timed to the 90s
    // leak audio. A few words are caption-best-guesses.
    lyrics: [
      { timeMs: 800, text: "ਕਾਲੀਆਂ ਰਾਤਾਂ ਨੇ ਦਿੱਤਾ ਸਾਥ ਆ" },
      { timeMs: 3800, text: "ਬੜਾ ਤਾਰੇ ਮਿੱਤਰਾਂ ਦੇ ਦਿਨੇ ਦਿਨ ਜਾਂਦੇ ਚਮਕੀ" },
      { timeMs: 7000, text: "ਹਰ ਮੋੜ ਉੱਤੇ ਵੱਜਦੇ ਸਲੂਟ ਵੇਖ ਕੇ ਲੰਘੇ" },
      { timeMs: 10000, text: "ਉਹਨਾਂ ਦੇ ਨਾ ਸੰਗੀਆਂ ਚੋਂ ਵੱਟ ਕੇ ਕੁੜੇ ਜਵੇਂ" },
      { timeMs: 13000, text: "ਦੀ ਮੈਂ ਕਿਤੇ ਰਾਜਨੀਤੀ ਵਿੱਚ ਆ ਚੂੜ ਚੱਟ ਦਾ" },
      { timeMs: 16500, text: "ਨਿਸ਼ਾਨ ਹੁੰਦਾ ਤੇਰੇ ਕੁੜੇ" },
      { timeMs: 19000, text: "ਜਵੇਂ ਦੀ ਮੈਂ ਕਿਤੇ ਰਾਜਨੀਤੀ ਵਿੱਚ ਆ ਚੂੜ ਚੱਟ ਦਾ ਨਿਸ਼ਾਨ ਹੁੰਦਾ ਤੇਰੇ ਕੁੜੇ" },
      { timeMs: 23500, text: "ਤੇਰੇ ਕੁੜੇ ਕਰਨਾ ਸੰਪਰਕ ਕਰਤਾ ਮੈਂ ਜਵੇਂ ਕਿਤੇ" },
      { timeMs: 26500, text: "ਜਾਵਾਂ ਮੰਨਾ ਲੈਣ ਕੁੜੀਆਂ ਤਾਣੀਂ, ਓ ਮਹਲ ਪਾਉਣਾ ਦੀ" },
      { timeMs: 29500, text: "ਮੈਂ ਬੰਦ ਕਰਤਾ ਗੱਭਰੂ ਦਾ ਕਿਸੇ ਨਾਲ" },
      { timeMs: 32500, text: "ਵੈਰ ਨਾ ਚੱਲੇ ਜਿੱਥੇ ਯਾਰਾਂ ਦਾ" },
      { timeMs: 35500, text: "ਆ ਚੂੜ ਚੱਟ ਦਾ ਨਿਸ਼ਾਨ ਹੁੰਦਾ ਤੇਰੇ ਕੁੜੇ" },
      { timeMs: 38500, text: "ਜਵੇਂ ਦੀ ਮੈਂ ਕਿਤੇ ਰਾਜਨੀਤੀ ਵਿੱਚ ਆ ਚੂੜ ਚੱਟ ਦਾ ਨਿਸ਼ਾਨ ਹੁੰਦਾ ਤੇਰੇ ਕੁੜੇ" },
      { timeMs: 48000, text: "ਕਾਲੀਆਂ ਰਾਤਾਂ ਨੇ ਦਿੱਤਾ ਸਾਥ ਆ" },
      { timeMs: 51000, text: "ਬੜਾ ਤਾਰੇ ਮਿੱਤਰਾਂ ਦੇ ਦਿਨੇ ਦਿਨ ਜਾਂਦੇ ਚਮਕੀ" },
      { timeMs: 54000, text: "ਹਰ ਮੋੜ ਉੱਤੇ ਵੱਜਦੇ ਸਲੂਟ ਵੇਖ ਕੇ ਲੰਘੇ" },
      { timeMs: 57000, text: "ਉਹਨਾਂ ਦੇ ਨਾ ਸੰਗੀਆਂ ਚੋਂ ਵੱਟ ਕੇ ਕੁੜੇ ਜਵੇਂ ਦੀ ਮੈਂ" },
      { timeMs: 60000, text: "ਕਿਤੇ ਰਾਜਨੀਤੀ ਵਿੱਚ ਆ ਚੂੜ ਚੱਟ ਦਾ ਨਿਸ਼ਾਨ ਹੁੰਦਾ ਤੇਰੇ ਕੁੜੇ" },
      { timeMs: 63500, text: "ਕਰਨਾ ਸੰਪਰਕ ਕਰਤਾ ਮੈਂ ਜਵੇਂ ਕਿਤੇ" },
      { timeMs: 66500, text: "ਜਾਵਾਂ ਮੰਨਾ ਲੈਣ ਕੁੜੀਆਂ ਤਾਣੀਂ, ਓ ਮਹਲ ਪਾਉਣਾ ਦੀ" },
      { timeMs: 69500, text: "ਮੈਂ ਬੰਦ ਕਰਤਾ ਗੱਭਰੂ ਦਾ ਕਿਸੇ ਨਾਲ" },
      { timeMs: 72500, text: "ਵੈਰ ਨਾ ਚੱਲੇ ਜਿੱਥੇ ਯਾਰਾਂ ਦਾ" },
      { timeMs: 75500, text: "ਆ ਕੁੜੇ ਜਵੇਂ ਦੀ ਮੈਂ ਕਿਤੇ ਰਾਜਨੀਤੀ ਵਿੱਚ ਆ ਚੂੜ" },
      { timeMs: 78500, text: "ਚੂੜ ਚੱਟ ਦਾ ਨਿਸ਼ਾਨ ਹੁੰਦਾ ਤੇਰੇ ਕੁੜੇ" },
    ],
  },
];
