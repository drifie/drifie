import { SocialLogin } from "@capgo/capacitor-social-login";
import { saveAvatar } from "./avatar";

// Google Sign-In (free — no billing). Paste the Web Client ID from
// Google Cloud Console > APIs & Services > Credentials here:
//   1. Create/select a project (free, no card needed)
//   2. Consent screen: app name "drifie", add your Gmail as test user
//   3. Create OAuth client: Web application -> copy Client ID
//   4. Create OAuth client: Android, package com.jamify.app,
//      SHA-1 = 63:11:39:64:74:1A:70:7C:D1:44:0B:9A:1C:96:52:78:94:E3:01:A8
//      (debug keystore — matches the APKs built so far)
export const GOOGLE_WEB_CLIENT_ID =
  "254658233557-0qk8e8rq9c83fu1tg5gnqujtv92n816e.apps.googleusercontent.com";

export interface GoogleProfile {
  name: string;
  email: string;
  photoUrl?: string;
}

const KEY = "drifie:google";
let initialized = false;

export function loadGoogleProfile(): GoogleProfile | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as GoogleProfile) : null;
  } catch {
    return null;
  }
}

function storeGoogleProfile(p: GoogleProfile): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("drifie:google"));
}

export async function signInWithGoogle(): Promise<GoogleProfile> {
  if (!GOOGLE_WEB_CLIENT_ID) {
    throw new Error(
      "Google login abhi setup nahi hai — Web Client ID daalna hoga (Google Cloud, bilkul free).",
    );
  }
  if (!initialized) {
    await SocialLogin.initialize({
      google: { webClientId: GOOGLE_WEB_CLIENT_ID, mode: "online" },
    });
    initialized = true;
  }
  const res: any = await SocialLogin.login({
    provider: "google",
    options: {},
  } as any);
  const raw = res?.result?.profile ?? res?.profile ?? res?.result ?? {};
  const profile: GoogleProfile = {
    name: String(raw.name ?? raw.givenName ?? "User"),
    email: String(raw.email ?? ""),
    photoUrl: raw.imageUrl ?? raw.photoUrl ?? undefined,
  };
  storeGoogleProfile(profile);
  if (profile.photoUrl) saveAvatar(profile.photoUrl);
  return profile;
}

export async function signOutGoogle(): Promise<void> {
  try {
    await SocialLogin.logout({ provider: "google" } as any);
  } catch {
    /* ignore */
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  saveAvatar(null);
  window.dispatchEvent(new CustomEvent("drifie:google"));
}
