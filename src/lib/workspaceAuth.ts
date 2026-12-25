import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { auth } from './firebase';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

// In-memory cache only (never stored in localStorage or sessionStorage)
let cachedWorkspaceToken: string | null = null;
let cachedWorkspaceUid: string | null = null;
let isConnectingWorkspace = false;
let watcherStarted = false;

const listeners = new Set<(connected: boolean, uid: string | null) => void>();

function notifyListeners() {
  const connected = Boolean(cachedWorkspaceToken && cachedWorkspaceUid);
  listeners.forEach((cb) => cb(connected, cachedWorkspaceUid));
}

export function initWorkspaceTokenWatcher(): () => void {
  if (!watcherStarted) {
    watcherStarted = true;
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        cachedWorkspaceToken = null;
        cachedWorkspaceUid = null;
        notifyListeners();
      } else if (cachedWorkspaceUid && user.uid !== cachedWorkspaceUid && !isConnectingWorkspace) {
        cachedWorkspaceToken = null;
        cachedWorkspaceUid = null;
        notifyListeners();
      }
    });
  }
  return () => {
    // Shared auth watcher stays bound to app lifecycle
  };
}

export function subscribeWorkspaceToken(
  cb: (connected: boolean, uid: string | null) => void
): () => void {
  initWorkspaceTokenWatcher();
  listeners.add(cb);
  cb(Boolean(cachedWorkspaceToken && cachedWorkspaceUid), cachedWorkspaceUid);
  return () => {
    listeners.delete(cb);
  };
}

export function getWorkspaceAccessToken(): string | null {
  if (!auth.currentUser || auth.currentUser.uid !== cachedWorkspaceUid) {
    return null;
  }
  return cachedWorkspaceToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceToken = null;
  cachedWorkspaceUid = null;
  notifyListeners();
}

export async function connectGoogleWorkspace(): Promise<{ user: User; accessToken: string }> {
  initWorkspaceTokenWatcher();
  const provider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({
    prompt: 'consent select_account',
  });

  try {
    isConnectingWorkspace = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Tidak mendapatkan izin akses Google Calendar & Sheets. Coba lagi dan pastikan semua izin dicentang.');
    }
    cachedWorkspaceToken = credential.accessToken;
    cachedWorkspaceUid = result.user.uid;
    notifyListeners();
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isConnectingWorkspace = false;
  }
}
