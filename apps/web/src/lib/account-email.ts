import {
  type Auth,
  type User as FirebaseUser,
  sendEmailVerification,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { ApiError } from '@/lib/api';

/**
 * Account emails (verification, password reset).
 *
 * The API sends them through its own mail service. When that service fails
 * (HTTP 5xx or no response), Firebase's built-in mailer sends the same email
 * instead, so a mail outage never leaves a user without a link. A 4xx
 * (throttled, bad request) is a real answer and is passed on unchanged.
 */
export function isMailServiceFailure(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.status === undefined || error.status >= 500;
}

type Post = (path: string) => Promise<unknown>;

/** Settings → resend verification. */
export async function resendVerificationEmail(auth: Auth | null | undefined, post: Post): Promise<void> {
  try {
    await post('/auth/send-verification');
  } catch (error) {
    const current = auth?.currentUser;
    if (!current || !isMailServiceFailure(error)) throw error;
    await sendEmailVerification(current);
  }
}

/** Settings → change password: a reset link to the signed-in user's own address. */
export async function sendOwnPasswordReset(auth: Auth | null | undefined, post: Post): Promise<void> {
  try {
    await post('/auth/me/reset-password');
  } catch (error) {
    const email = auth?.currentUser?.email;
    if (!auth || !email || !isMailServiceFailure(error)) throw error;
    await sendPasswordResetEmail(auth, email);
  }
}

/**
 * Sign-up: the `/auth/verify` response that created the account says the API
 * could not send the verification email, so Firebase sends it. Best-effort —
 * the verify-email page still offers "resend". Register and the auth listener
 * can both receive that one response, so it is sent at most once per account.
 */
const fallbackSentFor = new Set<string>();

export function sendSignupVerificationFallback(
  verificationEmailFailed: boolean | undefined,
  fbUser: FirebaseUser,
): void {
  if (!verificationEmailFailed || fbUser.emailVerified || fallbackSentFor.has(fbUser.uid)) return;
  fallbackSentFor.add(fbUser.uid);
  sendEmailVerification(fbUser).catch((err) => console.error('Fallback verification email failed:', err));
}
