import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Auth, User as FirebaseUser } from 'firebase/auth';
import { sendEmailVerification, sendPasswordResetEmail } from 'firebase/auth';
import { ApiError } from '@/lib/api';

vi.mock('@/lib/firebase', () => ({ auth: {}, db: {}, storage: {}, app: {}, isConfigured: false, googleProvider: {} }));
import {
  isMailServiceFailure,
  resendVerificationEmail,
  sendForgotPasswordEmail,
  sendOwnPasswordReset,
  sendSignupVerificationFallback,
} from './account-email';

const fbUser = { uid: 'u-1', email: 'dee@example.test', emailVerified: false } as unknown as FirebaseUser;
const auth = { currentUser: fbUser } as unknown as Auth;
const http = (status: number) => new ApiError('x', { kind: 'http', status });

beforeEach(() => {
  vi.mocked(sendEmailVerification).mockReset().mockResolvedValue(undefined);
  vi.mocked(sendPasswordResetEmail).mockReset().mockResolvedValue(undefined);
});

describe('isMailServiceFailure', () => {
  it('is true for 5xx and for no response, false for 4xx and other errors', () => {
    expect(isMailServiceFailure(http(500))).toBe(true);
    expect(isMailServiceFailure(new ApiError('x', { kind: 'timeout' }))).toBe(true);
    expect(isMailServiceFailure(http(429))).toBe(false);
    expect(isMailServiceFailure(new Error('x'))).toBe(false);
  });
});

describe('resendVerificationEmail', () => {
  it('uses only the API when it succeeds', async () => {
    const post = vi.fn().mockResolvedValue({});
    await resendVerificationEmail(auth, post);
    expect(post).toHaveBeenCalledWith('/auth/send-verification');
    expect(sendEmailVerification).not.toHaveBeenCalled();
  });

  it('has Firebase send it when the API mail service fails', async () => {
    await resendVerificationEmail(auth, vi.fn().mockRejectedValue(http(500)));
    expect(sendEmailVerification).toHaveBeenCalledWith(fbUser);
  });

  it('passes a throttle (429) on and sends nothing', async () => {
    await expect(resendVerificationEmail(auth, vi.fn().mockRejectedValue(http(429)))).rejects.toBeInstanceOf(ApiError);
    expect(sendEmailVerification).not.toHaveBeenCalled();
  });
});

describe('sendOwnPasswordReset', () => {
  it('falls back to Firebase for the signed-in address on a 500', async () => {
    await sendOwnPasswordReset(auth, vi.fn().mockRejectedValue(http(500)));
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(auth, 'dee@example.test');
  });

  it('does not double-send when the API succeeds', async () => {
    await sendOwnPasswordReset(auth, vi.fn().mockResolvedValue({}));
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });
});

describe('sendForgotPasswordEmail', () => {
  it('sends through Firebase', async () => {
    await sendForgotPasswordEmail(auth, 'dee@example.test');
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(auth, 'dee@example.test');
  });

  it('answers an unknown address exactly like a known one', async () => {
    vi.mocked(sendPasswordResetEmail).mockRejectedValue({ code: 'auth/user-not-found' });
    await expect(sendForgotPasswordEmail(auth, 'nobody@example.test')).resolves.toBeUndefined();
  });

  it('reports other failures', async () => {
    vi.mocked(sendPasswordResetEmail).mockRejectedValue({ code: 'auth/network-request-failed' });
    await expect(sendForgotPasswordEmail(auth, 'dee@example.test')).rejects.toEqual({ code: 'auth/network-request-failed' });
  });
});

describe('sendSignupVerificationFallback', () => {
  it('sends only when the API said it could not', () => {
    sendSignupVerificationFallback(undefined, fbUser);
    expect(sendEmailVerification).not.toHaveBeenCalled();
    sendSignupVerificationFallback(true, fbUser);
    expect(sendEmailVerification).toHaveBeenCalledWith(fbUser);
  });

  it('sends once even when two callers see the same response', () => {
    const u = { ...fbUser, uid: 'u-twice' } as FirebaseUser;
    sendSignupVerificationFallback(true, u);
    sendSignupVerificationFallback(true, u);
    expect(sendEmailVerification).toHaveBeenCalledTimes(1);
  });

  it('never sends to an already verified address', () => {
    sendSignupVerificationFallback(true, { ...fbUser, uid: 'u-verified', emailVerified: true } as FirebaseUser);
    expect(sendEmailVerification).not.toHaveBeenCalled();
  });
});
