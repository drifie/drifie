import type { Track } from "./types";

// What is ACTUALLY playing (not what the catalogue says exists). Used
// for the Apple Music-style quality badge in the full player.
export interface QualityInfo {
  label: string;
  lossless: boolean;
}

export function qualityOf(track: Track | null | undefined): QualityInfo | null {
  if (!track) return null;
  const url = (track.streamUrl ?? "").toLowerCase();
  const q = (track.quality ?? "").toLowerCase();

  // Files on the device (downloads): judge by the saved file itself.
  if (/\.(flac)(?:$|[?#])/.test(url) || q === "flac file") return { label: "Lossless · FLAC", lossless: true };
  if (/\.(wav)(?:$|[?#])/.test(url) || q === "wav file") return { label: "Lossless · WAV", lossless: true };

  switch (track.source) {
    case "jamendo":
      // Jamendo streams are requested with format=flac.
      return url.includes("format=flac") || q === "flac"
        ? { label: "Lossless · FLAC", lossless: true }
        : { label: "MP3", lossless: false };
    case "audius":
      // Audius always STREAMS a transcoded MP3; the lossless original is
      // only used when the song is downloaded.
      return { label: "MP3", lossless: false };
    case "jiosaavn": {
      const kbps = /_(320|160|96|48|12)\.(?:mp4|m4a)/.exec(url)?.[1];
      return { label: kbps ? `AAC ${kbps}` : "AAC", lossless: false };
    }
    case "local":
      if (/\.(m4a|mp4|aac)(?:$|[?#])/.test(url) || q === "aac file") return { label: "AAC", lossless: false };
      return { label: "MP3", lossless: false };
    default:
      return { label: "Stream", lossless: false };
  }
}
