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

let bundlePromise: Promise<FirebaseAuthBundle> | null = null;

async function loadFirebaseAuth(): Promise<FirebaseAuthBundle> {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      const [{ initializeApp }, firebaseAuth, { default: firebaseConfig }] =
        await Promise.all([
          import('firebase/app'),
          import('firebase/auth'),
          import('../../firebase-applet-config.json'),
        ]);
      const app = initializeApp(firebaseConfig);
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
