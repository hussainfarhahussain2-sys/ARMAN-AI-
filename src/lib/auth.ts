import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import type { UserProfile } from "./types";

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Keep OAuth access token strictly in memory only; cleared automatically on sign-out.
let cachedGoogleAccessToken: string | null = null;

export function getCachedGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

function deriveNameFromEmail(email: string | null): string {
  if (!email) return "User";
  const localPart = email.split("@")[0] || "User";
  const cleaned = localPart.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "User";
  return cleaned
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function toUserProfile(user: User): UserProfile {
  const rawName = (user.displayName || "").trim();
  const displayName = rawName || deriveNameFromEmail(user.email);
  const firstName = displayName.split(/\s+/)[0] || displayName;

  return {
    uid: user.uid,
    displayName,
    firstName,
    email: user.email || "",
    photoURL: user.photoURL || null,
  };
}

export function subscribeToAuth(
  onChange: (profile: UserProfile | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedGoogleAccessToken = null;
      onChange(null);
      return;
    }
    onChange(toUserProfile(user));
  });
}

function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";

  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Google sign-in popup was closed before finishing. Please try again.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google sign-in popup. Please allow popups for this site and retry.";
    case "auth/network-request-failed":
      return "Network error while connecting to Google. Check your internet connection and retry.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized for Google sign-in yet. Check Firebase Authentication authorized domains.";
    default:
      return err instanceof Error && err.message
        ? err.message
        : "Could not complete Google sign-in. Please try again.";
  }
}

export async function signInWithGoogle(): Promise<UserProfile> {
  const provider = new GoogleAuthProvider();
  provider.addScope("https://www.googleapis.com/auth/userinfo.profile");
  provider.addScope("https://www.googleapis.com/auth/userinfo.email");
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedGoogleAccessToken = credential?.accessToken ?? null;
    return toUserProfile(result.user);
  } catch (err) {
    throw new Error(formatGoogleAuthError(err));
  }
}

export async function signOutUser(): Promise<void> {
  cachedGoogleAccessToken = null;
  await signOut(auth);
}
