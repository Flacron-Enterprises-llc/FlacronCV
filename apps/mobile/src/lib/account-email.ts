import axios from 'axios';
import {
  sendEmailVerification,
  sendPasswordResetEmail,
  type Auth,
  type User as FirebaseUser,
} from '@firebase/auth';

/**
 * Account emails (verification, password reset) — same rules as the website
 * (apps/web/src/lib/account-email.ts).
 *
 * The API sends them through its own mail service (SES). When that service
 * fails (HTTP 5xx or no response), Firebase's built-in mailer sends the same
 * email instead, so a mail outage never leaves a user without a link. A 4xx
 * (429 "wait a few minutes", 400) is a real answer and is passed on unchanged.
 * If the Firebase fallback fails too, the original API error is rethrown so the
 * screen shows the usual message.
 */
export function isMailServiceFailure(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === undefined || status >= 500;
}

type Post = (path: string) => Promise<unknown>;

/** Dashboard banner → "Resend verification email". */
export async function resendVerificationEmail(post: Post, current: FirebaseUser | null | undefined): Promise<void> {
  try {
    await post('/auth/send-verification');
  } catch (error) {
    if (!current || !isMailServiceFailure(error)) throw error;
    try {
      await sendEmailVerification(current);
    } catch {
      throw error;
    }
  }
}

/** Settings → change password: a reset link to the signed-in user's own address. */
export async function sendOwnPasswordReset(post: Post, auth: Auth): Promise<void> {
  try {
    await post('/auth/me/reset-password');
  } catch (error) {
    const email = auth.currentUser?.email;
    if (!email || !isMailServiceFailure(error)) throw error;
    try {
      await sendPasswordResetEmail(auth, email);
    } catch {
      throw error;
    }
  }
}

/**
 * Sign-up: the `/auth/verify` response that created the account says the API
 * could not send the verification email, so Firebase sends it. Best-effort.
 * `register` and the auth listener (`syncUser`) can both receive that one
 * response, so it is sent at most once per account.
 */
const fallbackSentFor = new Set<string>();

export function sendSignupVerificationFallback(
  verificationEmailFailed: boolean | undefined,
  fbUser: FirebaseUser | null | undefined,
): void {
  if (!verificationEmailFailed || !fbUser || fbUser.emailVerified || fallbackSentFor.has(fbUser.uid)) return;
  fallbackSentFor.add(fbUser.uid);
  sendEmailVerification(fbUser).catch(() => {
    /* best-effort: the dashboard banner still offers "Resend" */
  });
}
