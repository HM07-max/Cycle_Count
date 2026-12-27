import type { FirebaseOptions } from 'firebase/app';
import type { Auth, GoogleAuthProvider, User } from 'firebase/auth';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

let isSigningIn = false;
// Strictly in-memory token cache (never persisted to localStorage or sessionStorage).
let cachedAccessToken: string | null = null;

interface FirebaseAuthBundle {
  auth: Auth;
  provider: GoogleAuthProvider;
  firebaseAuth: typeof import('firebase/auth');
}

export class FirebaseAuthConfigurationError extends Error {
  constructor() {
    super(
      'Firebase sign-in is not configured. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, and VITE_FIREBASE_APP_ID in .env.local or GitHub Actions.'
    );
    this.name = 'FirebaseAuthConfigurationError';
  }
}

let bundlePromise: Promise<FirebaseAuthBundle> | null = null;

function getFirebaseConfig(): FirebaseOptions {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;

  if (!apiKey || !authDomain || !projectId || !appId) {
    throw new FirebaseAuthConfigurationError();
  }

  return { apiKey, authDomain, projectId, appId };
}

async function loadFirebaseAuth(): Promise<FirebaseAuthBundle> {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      const firebaseConfig = getFirebaseConfig();
      const [firebaseApp, firebaseAuth] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
      ]);
      const app = firebaseApp.initializeApp(firebaseConfig);
      const auth = firebaseAuth.getAuth(app);
      const provider = new firebaseAuth.GoogleAuthProvider();
      WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
      provider.setCustomParameters({ prompt: 'select_account' });
      return { auth, provider, firebaseAuth };
    })();
  }
  return bundlePromise;
}

export function initAuth(
  onAuthSuccess: (user: User, token: string) => void,
  onAuthFailure: () => void
): () => void {
  let cancelled = false;
  let unsubscribe: (() => void) | null = null;

  loadFirebaseAuth()
    .then(({ auth, firebaseAuth }) => {
      if (cancelled) return;
      unsubscribe = firebaseAuth.onAuthStateChanged(auth, (user) => {
        if (user) {
          if (cachedAccessToken) {
            onAuthSuccess(user, cachedAccessToken);
          } else if (!isSigningIn) {
            cachedAccessToken = null;
            onAuthFailure();
          }
        } else {
          cachedAccessToken = null;
          onAuthFailure();
        }
      });
    })
    .catch(() => {
      if (!cancelled) {
        cachedAccessToken = null;
        onAuthFailure();
      }
    });

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  const { auth, provider, firebaseAuth } = await loadFirebaseAuth();
  try {
    isSigningIn = true;
    const result = await firebaseAuth.signInWithPopup(auth, provider);
    const credential = firebaseAuth.GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to receive access token from Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  if (!bundlePromise) return;
  const { auth } = await loadFirebaseAuth();
  await auth.signOut();
}
