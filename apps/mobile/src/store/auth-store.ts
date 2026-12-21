import {
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  type AuthCredential,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  User as FirebaseUser,
} from '@firebase/auth';
import axios from 'axios';
import { create } from 'zustand';
import { getFirebaseAuth } from '../lib/firebase';
import { api } from '../lib/api';
import {
  fetchLegalAcceptanceRecord,
  retryPendingLegalAcceptance,
} from '../lib/legal-acceptance';
import { secureStore } from '../lib/secure-store';
import { requestFailureMessage } from '../lib/api-errors';
import {
  resendVerificationEmail,
  sendOwnPasswordReset,
  sendSignupVerificationFallback,
} from '../lib/account-email';
import { t } from '../i18n';
import { User } from '../types/user.types';

/** What the native Apple sheet returns, plus the raw nonce whose hash was sent to Apple. */
export interface AppleSignInResult {
  identityToken: string;
  rawNonce: string;
  /** Apple sends the name only on the first sign-in, and only if the person shares it. */
  fullName?: string | null;
}

type SetState = (partial: Partial<AuthState>) => void;

/**
 * Shared by Google and Apple: sign in with the provider credential, then work
 * out whether this account still owes the legal agreement (new account, or a
 * consent flag left on this device). With `gateNewUser`, the dashboard stays
 * locked (legalGate) until the screen records the agreement.
 */
async function signInWithProvider(
  set: SetState,
  credential: AuthCredential,
  opts: { gateNewUser?: boolean } | undefined,
  afterSignIn?: (user: FirebaseUser) => Promise<void>,
): Promise<{ isNewUser: boolean; uid: string }> {
  set({ isLoading: true, error: null });
  try {
    // Block dashboard redirect until we know whether this is a new user.
    // additionalUserInfo.isNewUser is only available AFTER signInWithCredential.
    if (opts?.gateNewUser) set({ legalGate: true });

    const result = await signInWithCredential(getFirebaseAuth(), credential);
    const uid = result.user.uid;
    if (afterSignIn) {
      try {
        await afterSignIn(result.user);
      } catch {
        // Profile extras (Apple name) are best-effort; the sign-in itself worked.
      }
    }
    const info = getAdditionalUserInfo(result);
    // Fallback: if additionalUserInfo is missing, treat as new so they cannot slip through.
    const isExplicitlyExisting = info?.isNewUser === false;
    const consentUid = await secureStore.getPendingLegalConsent();
    const stillNeedsConsent = consentUid === uid;

    if (opts?.gateNewUser && isExplicitlyExisting && !stillNeedsConsent) {
      set({ legalGate: false });
      return { isNewUser: false, uid };
    }

    if (!isExplicitlyExisting || stillNeedsConsent) {
      await secureStore.setPendingLegalConsent(uid);
    }

    if (opts?.gateNewUser) {
      set({ legalGate: true });
      return { isNewUser: true, uid };
    }

    return { isNewUser: !isExplicitlyExisting, uid };
  } catch (err: unknown) {
    if (opts?.gateNewUser) set({ legalGate: false });
    const message = getFirebaseErrorMessage(err);
    set({ error: message });
    throw new Error(message);
  } finally {
    set({ isLoading: false });
  }
}

interface AuthState {
  firebaseUser: FirebaseUser | null;
  user: User | null;
  isLoading: boolean;
  isInitialized: boolean;
  emailVerified: boolean;
  error: string | null;
  /**
   * Set when POST /auth/verify fails. Firebase session stays; legalGate is
   * not touched. Screens must not treat a missing `user` as a new Free account.
   */
  userSyncError: string | null;
  /** True while a new signup has not ticked the legal modal (any method). */
  legalGate: boolean;

  // Actions
  initialize: () => () => void;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (
    idToken: string,
    opts?: { gateNewUser?: boolean },
  ) => Promise<{ isNewUser: boolean; uid: string }>;
  /** Sign in with Apple (iOS). Same new-user / legal-gate contract as loginWithGoogle. */
  loginWithApple: (
    apple: AppleSignInResult,
    opts?: { gateNewUser?: boolean },
  ) => Promise<{ isNewUser: boolean; uid: string }>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  /** Settings → change password: reset link to the signed-in address (failures are reported). */
  resetOwnPassword: () => Promise<void>;
  resendVerification: () => Promise<void>;
  /** Reload Firebase user + force token refresh / syncUser. Returns emailVerified. */
  confirmEmailVerified: () => Promise<boolean>;
  syncUser: () => Promise<void>;
  setLegalGate: (legalGate: boolean) => void;
  setError: (error: string | null) => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  firebaseUser: null,
  user: null,
  isLoading: false,
  isInitialized: false,
  emailVerified: false,
  error: null,
  userSyncError: null,
  legalGate: false,

  initialize: () => {
    const unsubscribe = getFirebaseAuth().onAuthStateChanged(async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const token = await firebaseUser.getIdToken();
          await secureStore.setAuthToken(token);
          await secureStore.setUserId(firebaseUser.uid);

          const consentUid = await secureStore.getPendingLegalConsent();
          let consentGate = consentUid === firebaseUser.uid;
          // Only when the device flag matches: a leftover uid on an already-
          // accepted account must not lock them out. Do not GET on every cold
          // start — { acceptance: null } is also grandfathered (L1).
          if (consentGate) {
            try {
              const mine = await fetchLegalAcceptanceRecord();
              if (mine?.acceptance != null) {
                await secureStore.clearPendingLegalConsent();
                consentGate = false;
              }
            } catch {
              // Stay gated. Modal is the forward path.
            }
          }

          set({
            firebaseUser,
            emailVerified: firebaseUser.emailVerified,
            // Spread-true only: in-memory legalGate during register() must not
            // be cleared if onAuthStateChanged wins the race before the flag write.
            ...(consentGate ? { legalGate: true } : {}),
          });

          // Sync user profile with backend
          await get().syncUser();
        } catch {
          set({ firebaseUser: null, user: null, userSyncError: null, legalGate: false });
        }
      } else {
        await secureStore.clearAll();
        set({
          firebaseUser: null,
          user: null,
          emailVerified: false,
          userSyncError: null,
          legalGate: false,
        });
      }
      set({ isInitialized: true });
    });
    return unsubscribe;
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
      // onAuthStateChanged handles the rest
    } catch (err: unknown) {
      const message = getFirebaseErrorMessage(err);
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ isLoading: false });
    }
  },

  loginWithGoogle: (idToken: string, opts) =>
    signInWithProvider(set, GoogleAuthProvider.credential(idToken), opts),

  loginWithApple: (apple, opts) =>
    signInWithProvider(
      set,
      new OAuthProvider('apple.com').credential({ idToken: apple.identityToken, rawNonce: apple.rawNonce }),
      opts,
      async (user) => {
        const name = apple.fullName?.trim();
        if (name && !user.displayName) {
          await updateProfile(user, { displayName: name });
          void get().syncUser();
        }
      },
    ),

  register: async (email, password, displayName) => {
    set({ isLoading: true, error: null });
    try {
      const credential = await createUserWithEmailAndPassword(getFirebaseAuth(), email, password);
      // Before any other await: a crash after Auth must still re-gate on relaunch.
      await secureStore.setPendingLegalConsent(credential.user.uid);
      set({ legalGate: true });
      await updateProfile(credential.user, { displayName });
      // Verification email is sent by POST /auth/verify → SES (same as web).
      // Firebase's mailer sends it only when that response says SES failed
      // (`verificationEmailFailed`) — never both, so no second email.
      const token = await credential.user.getIdToken();
      await secureStore.setAuthToken(token);

      // Nest verify — not Firebase. Fail soft: Auth + consent flag already
      // exist; the screen must still record legal and open the dashboard
      // (userSyncError / retry). Throwing here skipped finishAcceptance.
      try {
        const synced = await api.post<{ verificationEmailFailed?: boolean } | null>('/auth/verify');
        sendSignupVerificationFallback(synced?.verificationEmailFailed, credential.user);
      } catch (verifyErr: unknown) {
        const message = requestFailureMessage(
          verifyErr,
          t('auth.store.loadAccountFailed'),
        );
        set({ error: message, userSyncError: message });
      }
    } catch (err: unknown) {
      const message = getFirebaseErrorMessage(err);
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ isLoading: false });
    }
  },

  logout: async () => {
    // Unregister while auth still works; then clear local schedules. Dynamic
    // imports avoid a push.ts ↔ auth-store cycle.
    try {
      const { unregisterExpoPushToken } = await import('../lib/push');
      await unregisterExpoPushToken();
    } catch {
      /* best-effort */
    }
    try {
      const { cancelAllJobReminders } = await import('../lib/job-reminders');
      await cancelAllJobReminders();
    } catch {
      /* best-effort */
    }
    try {
      const Notifications = await import('expo-notifications');
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {
      /* best-effort */
    }
    // Cached account data and unsaved career edits live only in memory; never
    // carry them to the next account (see lib/session-cleanup.ts).
    const [{ careerDrafts }, { queryClient }, { clearAccountCaches }] = await Promise.all([
      import('./career-drafts'),
      import('../providers/QueryProvider'),
      import('../lib/session-cleanup'),
    ]);
    clearAccountCaches({ queryClient, careerDrafts });

    try {
      await signOut(getFirebaseAuth());
      await secureStore.clearAll();
      set({ firebaseUser: null, user: null, emailVerified: false, userSyncError: null, legalGate: false });
    } catch {
      // Force cleanup even on error
      await secureStore.clearAll();
      set({ firebaseUser: null, user: null, emailVerified: false, userSyncError: null, legalGate: false });
    }
  },

  resetPassword: async (email) => {
    set({ isLoading: true, error: null });
    try {
      await api.post('/auth/reset-password', { email });
    } catch (err: unknown) {
      // API route — Nest message / network, not Firebase Auth codes.
      const message = requestFailureMessage(err, t('auth.store.resetEmailFailed'));
      set({ error: message });
      throw new Error(message);
    } finally {
      set({ isLoading: false });
    }
  },

  resetOwnPassword: async () => {
    try {
      await sendOwnPasswordReset((path) => api.post(path), getFirebaseAuth());
    } catch (err: unknown) {
      throw new Error(requestFailureMessage(err, t('auth.store.resetEmailFailed')));
    }
  },

  resendVerification: async () => {
    set({ isLoading: true, error: null });
    try {
      await resendVerificationEmail((path) => api.post(path), getFirebaseAuth().currentUser);
    } catch (err: unknown) {
      // API route — Nest message / network, not Firebase Auth codes.
      // Rethrow the original error so callers can branch on HTTP status (e.g. 429).
      const message = requestFailureMessage(err, t('auth.store.verificationEmailFailed'));
      set({ error: message });
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  confirmEmailVerified: async () => {
    const auth = getFirebaseAuth();
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    const refreshed = auth.currentUser;
    const verified = refreshed?.emailVerified ?? false;
    set({
      emailVerified: verified,
      firebaseUser: refreshed,
    });
    // Force ID token refresh so the next create/AI call carries email_verified.
    await get().syncUser();
    return verified;
  },

  syncUser: async () => {
    try {
      const { firebaseUser } = get();
      if (!firebaseUser) return;

      // Refresh token before syncing
      const token = await firebaseUser.getIdToken(true);
      await secureStore.setAuthToken(token);

      // `verificationEmailFailed` is response-only (never stored on the user).
      const synced = await api.post<(User & { verificationEmailFailed?: boolean }) | null>('/auth/verify');
      sendSignupVerificationFallback(synced?.verificationEmailFailed, firebaseUser);
      const user = synced ? { ...synced } : synced;
      if (user) delete user.verificationEmailFailed;
      set({ user: user as User, userSyncError: null });
      const acceptedPending = await retryPendingLegalAcceptance();
      if (acceptedPending) {
        set({ legalGate: false });
      }
    } catch (err) {
      // Do not rethrow: initialize() would clear firebaseUser and bounce
      // to login. Do not touch legalGate. Keep any previously synced user.
      const userSyncError =
        axios.isAxiosError(err) && !err.response
          ? t('auth.store.noConnection')
          : t('auth.store.loadAccountFailed');
      set({ userSyncError });
    }
  },

  setLegalGate: (legalGate) => set({ legalGate }),
  setError: (error) => set({ error }),
  clearError: () => set({ error: null }),
}));

function getFirebaseErrorMessage(err: unknown): string {
  const error = err as { code?: string; message?: string };
  switch (error.code) {
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return t('auth.store.invalidCredentials');
    case 'auth/email-already-in-use':
      return t('auth.store.emailInUse');
    case 'auth/weak-password':
      return t('auth.store.weakPassword');
    case 'auth/invalid-email':
      return t('auth.store.invalidEmail');
    case 'auth/too-many-requests':
      return t('auth.store.tooManyAttempts');
    case 'auth/network-request-failed':
      return t('auth.store.networkError');
    case 'auth/account-exists-with-different-credential':
      return t('auth.store.differentSignInMethod');
    default:
      return error.message ?? 'An unexpected error occurred.';
  }
}
