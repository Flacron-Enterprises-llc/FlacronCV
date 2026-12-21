import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fb = vi.hoisted(() => ({
  sendEmailVerification: vi.fn(async () => undefined),
  sendPasswordResetEmail: vi.fn(async () => undefined),
}));
vi.mock('@firebase/auth', () => fb);

const {
  isMailServiceFailure,
  resendVerificationEmail,
  sendOwnPasswordReset,
  sendSignupVerificationFallback,
} = await import('./account-email');

const fbUser = { uid: 'u-1', email: 'dee@example.test', emailVerified: false } as never;
const auth = { currentUser: fbUser } as never;

function http(status: number): AxiosError {
  const headers = new AxiosHeaders();
  return new AxiosError('x', 'ERR', { headers } as never, {}, { status, data: {}, statusText: '', headers, config: { headers } as never });
}
const noResponse = () => new AxiosError('timeout', 'ECONNABORTED');

beforeEach(() => {
  fb.sendEmailVerification.mockReset().mockResolvedValue(undefined);
  fb.sendPasswordResetEmail.mockReset().mockResolvedValue(undefined);
});

describe('isMailServiceFailure', () => {
  it('is true for 5xx and for no response, false for 4xx and non-HTTP errors', () => {
    expect(isMailServiceFailure(http(500))).toBe(true);
    expect(isMailServiceFailure(noResponse())).toBe(true);
    expect(isMailServiceFailure(http(429))).toBe(false);
    expect(isMailServiceFailure(new Error('x'))).toBe(false);
  });
});

describe('resendVerificationEmail', () => {
  it('uses only the API when it succeeds', async () => {
    const post = vi.fn().mockResolvedValue({});
    await resendVerificationEmail(post, fbUser);
    expect(post).toHaveBeenCalledWith('/auth/send-verification');
    expect(fb.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('has Firebase send it when the API mail service fails', async () => {
    await resendVerificationEmail(vi.fn().mockRejectedValue(http(500)), fbUser);
    expect(fb.sendEmailVerification).toHaveBeenCalledWith(fbUser);
  });

  it('passes "wait a few minutes" (429) on and sends nothing', async () => {
    const err = http(429);
    await expect(resendVerificationEmail(vi.fn().mockRejectedValue(err), fbUser)).rejects.toBe(err);
    expect(fb.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('rethrows the API error when the fallback fails too', async () => {
    const err = http(503);
    fb.sendEmailVerification.mockRejectedValue(new Error('firebase down'));
    await expect(resendVerificationEmail(vi.fn().mockRejectedValue(err), fbUser)).rejects.toBe(err);
  });
});

describe('sendOwnPasswordReset', () => {
  it('uses the signed-in route and does not double-send', async () => {
    const post = vi.fn().mockResolvedValue({});
    await sendOwnPasswordReset(post, auth);
    expect(post).toHaveBeenCalledWith('/auth/me/reset-password');
    expect(fb.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('falls back to Firebase for the signed-in address on a 500', async () => {
    await sendOwnPasswordReset(vi.fn().mockRejectedValue(http(500)), auth);
    expect(fb.sendPasswordResetEmail).toHaveBeenCalledWith(auth, 'dee@example.test');
  });

  it('passes a 429 on', async () => {
    const err = http(429);
    await expect(sendOwnPasswordReset(vi.fn().mockRejectedValue(err), auth)).rejects.toBe(err);
    expect(fb.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
});

describe('sendSignupVerificationFallback', () => {
  it('sends only when the API said it could not', () => {
    sendSignupVerificationFallback(undefined, fbUser);
    expect(fb.sendEmailVerification).not.toHaveBeenCalled();
    sendSignupVerificationFallback(true, fbUser);
    expect(fb.sendEmailVerification).toHaveBeenCalledWith(fbUser);
  });

  it('sends once even when register and the auth listener both see the response', () => {
    const u = { uid: 'u-twice', emailVerified: false } as never;
    sendSignupVerificationFallback(true, u);
    sendSignupVerificationFallback(true, u);
    expect(fb.sendEmailVerification).toHaveBeenCalledTimes(1);
  });

  it('never sends to an already verified address or without a user', () => {
    sendSignupVerificationFallback(true, { uid: 'u-verified', emailVerified: true } as never);
    sendSignupVerificationFallback(true, null);
    expect(fb.sendEmailVerification).not.toHaveBeenCalled();
  });
});
