'use client';
import React, { useRef } from 'react';

import { useState, useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { isAllowed } from '@/lib/consent';
import { Link, useRouter, usePathname } from '@/i18n/routing';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { api, ApiError } from '@/lib/api';
import { useApiErrorMessage } from '@/hooks/useApiErrorMessage';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  User,
  UserProfile,
  UserPreferences,
  Locale,
  Theme,
  ProfileLinkField,
  ProfileLinkIssue,
  PROFILE_LINK_HOSTS,
  checkProfileLink,
  parseProfileLinkErrorCode,
} from '@flacroncv/shared-types';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import {
  Camera,
  Save,
  Trash2,
  Lock,
  Globe,
  Palette,
  Bell,
  Megaphone,
  Loader2,
  Download,
  LogOut,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { updateProfile } from 'firebase/auth';
import { storage, auth } from '@/lib/firebase';
import { fileToJpegBlob, ImageUploadError } from '@/lib/prepare-image-upload';
import { useAppTourReplay } from '@/components/onboarding/AppTourProvider';
import { TOUR_TARGETS } from '@/lib/app-tour';
import { isCareerEnabled, useCareerApi } from '@/components/career/CareerServices';
import { CareerErasureNeedsFreshSignIn, eraseCareerDataBeforeAccountDeletion } from '@/lib/career/account-deletion';

/** The avatar is a ≤512px JPEG; 30 s is far beyond any healthy upload of it. */
const AVATAR_UPLOAD_TIMEOUT_MS = 30_000;

export default function SettingsPage(): React.JSX.Element | null {
  const t = useTranslations('settings');
  const tTour = useTranslations('tour');
  const tCareerData = useTranslations('career.data');
  const careerApi = useCareerApi();
  const formatApiError = useApiErrorMessage();
  const { user, resetOwnPassword, refreshUser, logout } = useAuth();
  const { setTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  // The language the page is actually shown in. The form starts from this,
  // not from the stored account value: after a switch from the header (or a
  // stale account record) the two can differ, and a later Save must never
  // send the user back to a language they did not pick here.
  const uiLocale = useLocale() as Locale;
  const queryClient = useQueryClient();
  const replayTour = useAppTourReplay();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Per-field messages for LinkedIn/GitHub/Website, shown under the input that
  // is actually wrong rather than as one generic "save failed" toast.
  const [linkErrors, setLinkErrors] = useState<Partial<Record<ProfileLinkField, string>>>({});
  const [nameErrors, setNameErrors] = useState<{ firstName?: string; lastName?: string }>({});

  // The shared validator returns a reason code, not a sentence, so the message
  // is in the user's language. Static keys so keys-resolve can check them.
  const linkErrorMessage = (issue: ProfileLinkIssue): string => {
    switch (issue.code) {
      case 'too_long':
        return t('profile.linkErrors.too_long', { max: issue.max });
      case 'scheme':
        return t('profile.linkErrors.scheme');
      case 'host':
        return t('profile.linkErrors.host', { host: issue.host });
      case 'profile_path':
        return t('profile.linkErrors.profile_path', { host: issue.host });
      case 'invalid':
      default:
        return t('profile.linkErrors.invalid');
    }
  };

  // Profile form state
  const [profile, setProfile] = useState<Partial<UserProfile>>({
    firstName: '',
    lastName: '',
    headline: '',
    bio: '',
    location: '',
    linkedin: '',
    github: '',
    website: '',
  });

  // Preferences state
  const [preferences, setPreferences] = useState<Partial<UserPreferences>>({
    language: Locale.EN,
    theme: Theme.SYSTEM,
    emailNotifications: true,
    marketingEmails: false,
  });

  // Delete account modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  // Change password modal
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordResetSent, setPasswordResetSent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  // Privacy & data
  const [downloadingData, setDownloadingData] = useState(false);
  const [showSignOutAllModal, setShowSignOutAllModal] = useState(false);

  // Populate the form once per account, not on every `user` change: the user
  // object also changes when a theme pick is written back to the account (see
  // AuthProvider) or after a save, and re-populating then would discard edits
  // the user has typed but not saved yet.
  const populatedFor = useRef<string | null>(null);
  useEffect(() => {
    if (user && populatedFor.current !== user.uid) {
      populatedFor.current = user.uid;
      setProfile({
        firstName: user.profile?.firstName || '',
        lastName: user.profile?.lastName || '',
        headline: user.profile?.headline || '',
        bio: user.profile?.bio || '',
        location: user.profile?.location || '',
        linkedin: user.profile?.linkedin || '',
        github: user.profile?.github || '',
        website: user.profile?.website || '',
      });
      setPreferences({
        language: uiLocale || user.preferences?.language || Locale.EN,
        theme: user.preferences?.theme || Theme.SYSTEM,
        emailNotifications: user.preferences?.emailNotifications ?? true,
        marketingEmails: user.preferences?.marketingEmails ?? false,
      });
    }
  }, [user, uiLocale]);

  // Profile mutation
  const profileMutation = useMutation({
    mutationFn: (data: Partial<UserProfile>) => api.put<User>('/users/me', { profile: data }),
    onSuccess: async () => {
      toast.success(t('profile.saveSuccess'));
      await refreshUser();
      queryClient.invalidateQueries({ queryKey: ['user'] });
    },
    onError: (error: Error) => {
      // A link the server rejected belongs under its field, like the ones the
      // browser catches — not in an English toast.
      const linkError = error instanceof ApiError ? parseProfileLinkErrorCode(error.code) : undefined;
      if (linkError) {
        const { field, issue } = linkError;
        const host = PROFILE_LINK_HOSTS[field][0] ?? '';
        const detail: ProfileLinkIssue =
          issue === 'too_long'
            ? { code: 'too_long', max: 500 }
            : issue === 'host' || issue === 'profile_path'
              ? { code: issue, host }
              : { code: issue };
        setLinkErrors((errs) => ({ ...errs, [field]: linkErrorMessage(detail) }));
        toast.error(t('profile.fixLinks'));
        return;
      }
      toast.error(formatApiError(error, t('profile.saveError')));
    },
  });

  // Show the app in another language now. Same as the header switcher: the
  // browser copy needs Preferences consent; the URL locale does not.
  const switchUiLanguage = (language: Locale) => {
    if (isAllowed('preferences')) {
      try { localStorage.setItem('flacroncv_locale', language); } catch {}
    }
    router.replace(pathname, { locale: language });
  };

  // Picking a language applies it at once (like Theme) and saves it to the
  // account, instead of waiting for the Save button at the end of the card —
  // which is why changing it used to look like it did nothing.
  const languageMutation = useMutation({
    mutationFn: (language: Locale) =>
      api.patch<User>('/users/me/preferences', { language }),
    onSuccess: (_, language) => {
      queryClient.invalidateQueries({ queryKey: ['user'] });
      void refreshUser();
      switchUiLanguage(language);
    },
    onError: (error: Error) => {
      setPreferences((p) => ({ ...p, language: uiLocale }));
      toast.error(formatApiError(error, t('preferences.saveError')));
    },
  });

  // Preferences mutation
  const preferencesMutation = useMutation({
    mutationFn: (data: Partial<UserPreferences>) =>
      api.patch<User>('/users/me/preferences', data),
    onSuccess: (_, variables) => {
      toast.success(t('preferences.saveSuccess'));
      queryClient.invalidateQueries({ queryKey: ['user'] });
      // Keep the account in memory current, or the form would be reset to
      // the old values the next time it mounts (e.g. after a language switch).
      void refreshUser();

      // Apply theme immediately
      if (variables.theme) {
        setTheme(variables.theme);
      }

      // Switch only when the language actually changed: a Save for another
      // preference must not reload the page in the same language.
      if (variables.language && variables.language !== uiLocale) {
        switchUiLanguage(variables.language);
      }
    },
    onError: (error: Error) => {
      toast.error(formatApiError(error, t('preferences.saveError')));
    },
  });

  // Delete account mutation. With the career integration on, career data is
  // erased first (or left to the career service's closure sweep if it is
  // unreachable); off, this is exactly V1's original deletion.
  const deleteMutation = useMutation({
    mutationFn: async () => {
      await eraseCareerDataBeforeAccountDeletion(careerApi, isCareerEnabled(), async () => {
        const current = auth?.currentUser;
        if (!current) throw new Error('signed out');
        return current.getIdToken(true);
      });
      return api.delete('/users/me');
    },
    onSuccess: async () => {
      toast.success(t('account.deleteSuccess'));
      // Clear the local session — the server has revoked this account's refresh
      // token, so the client must not keep a signed-in state around. No
      // sign-out audit call: the API refuses the deleted account's token, so
      // it could only fail with a 401 in the console.
      try {
        await logout({ skipAudit: true });
      } catch {
        /* already deleted server-side; ignore */
      }
      router.push('/');
    },
    onError: (error: Error) => {
      if (error instanceof CareerErasureNeedsFreshSignIn) {
        toast.error(tCareerData('sign_in_again'));
        return;
      }
      toast.error(formatApiError(error, t('account.deleteError')));
    },
  });

  // Sign out of every device. Firebase Auth has no per-device session handle,
  // so this is all-or-nothing by nature — including this browser, which is why
  // it ends with a local sign-out and a redirect home.
  const signOutEverywhereMutation = useMutation({
    mutationFn: () => api.post('/users/me/sign-out-everywhere'),
    onSuccess: async () => {
      setShowSignOutAllModal(false);
      toast.success(t('account.signOutEverywhereSuccess'));
      try {
        await logout();
      } catch {
        /* the server already revoked this session; nothing left to clear */
      }
      router.push('/');
    },
    onError: (error: Error) => {
      toast.error(formatApiError(error, t('account.signOutEverywhereError')));
    },
  });

  // Right to Access / Portability: fetch the account's full export and save it
  // as a file the user keeps. Not a React Query mutation because the payload is
  // never cached — it goes straight to disk.
  const handleDownloadData = async () => {
    if (downloadingData) return;
    setDownloadingData(true);
    let objectUrl: string | null = null;
    try {
      // The export fans out across several collections server-side, so it needs
      // more than the client's default 15s budget.
      const data = await api.get<unknown>('/users/me/export', { timeoutMs: 60000 });

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `flacroncv-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      toast.success(t('account.downloadDataSuccess'));
    } catch (error) {
      toast.error(formatApiError(error, t('account.downloadDataError')));
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setDownloadingData(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!storage || !auth?.currentUser || !user) {
      toast.error(t('avatar.unavailable'));
      return;
    }

    setUploading(true);
    let localUrl: string | null = null;
    try {
      // Downscale and convert before the 5 MB rule. The original camera file
      // is often larger than that; the JPEG that is uploaded is not.
      const blob = await fileToJpegBlob(file, 512);
      localUrl = URL.createObjectURL(blob);
      setPreviewUrl(localUrl);

      const storageRef = ref(storage, `avatars/${user.uid}/${Date.now()}.jpg`);
      const uploadTask = uploadBytesResumable(storageRef, blob, { contentType: 'image/jpeg' });

      // An upload that never settles (unreachable Storage host, a stalled
      // connection) used to leave the spinner on the avatar forever. Give up
      // after AVATAR_UPLOAD_TIMEOUT_MS: cancel the task and report the failure.
      const downloadURL = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('avatar upload timed out'));
          uploadTask.cancel();
        }, AVATAR_UPLOAD_TIMEOUT_MS);
        uploadTask.on(
          'state_changed',
          null,
          (error) => {
            clearTimeout(timer);
            reject(error);
          },
          () => {
            getDownloadURL(uploadTask.snapshot.ref)
              .then(resolve, reject)
              .finally(() => clearTimeout(timer));
          },
        );
      });

      // Sync Firebase Auth profile
      await updateProfile(auth.currentUser!, { photoURL: downloadURL });

      // Persist to backend
      await api.put('/users/me', { photoURL: downloadURL });

      // Refresh global auth context so user.photoURL reflects the new URL
      await refreshUser();
      setPreviewUrl(null);

      toast.success(t('avatar.updated'));
    } catch (err: unknown) {
      setPreviewUrl(null);
      if (err instanceof ImageUploadError && err.code === 'INVALID_TYPE') {
        toast.error(t('avatar.invalidType'));
      } else if (err instanceof ImageUploadError && err.code === 'TOO_LARGE') {
        toast.error(t('avatar.tooLarge', { max: '5 MB' }));
      } else if (err instanceof ApiError) {
        toast.error(formatApiError(err, t('avatar.uploadFailed')));
      } else {
        // Storage/Auth SDK errors (and the timeout) carry English SDK text
        // such as "Firebase Storage: User canceled the upload" — never shown.
        toast.error(t('avatar.uploadFailed'));
      }
    } finally {
      setUploading(false);
      // Reset so the same file can be re-selected if needed
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user?.photoURL || uploading) return;
    setUploading(true);
    try {
      // Clear both the Firebase Auth photoURL and the backend record so the
      // avatar reverts to the initials fallback everywhere.
      if (auth?.currentUser) {
        await updateProfile(auth.currentUser, { photoURL: '' });
      }
      await api.put('/users/me', { photoURL: null });
      await refreshUser();
      setPreviewUrl(null);
      toast.success(t('avatar.removed'));
    } catch (err: any) {
      toast.error(formatApiError(err, t('avatar.uploadFailed')));
    } finally {
      setUploading(false);
    }
  };

  // Revoke the object URL created for the optimistic avatar preview when it is
  // replaced or the component unmounts — otherwise each preview leaks memory.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  /**
   * Validate the link fields with the SAME rule the API enforces, so the user
   * is corrected in place instead of after a round-trip and a red toast. The
   * server still re-checks — this is feedback, not the control.
   *
   * Saves the normalised value too, so pasting "github.com/name" is stored as
   * "https://github.com/name" rather than silently becoming a broken CV link.
   */
  const handleProfileSave = () => {
    const errors: Partial<Record<ProfileLinkField, string>> = {};
    const normalized = { ...profile };
    const nextNameErrors: { firstName?: string; lastName?: string } = {};
    if (!profile.firstName?.trim()) nextNameErrors.firstName = t('profile.firstNameRequired');
    if (!profile.lastName?.trim()) nextNameErrors.lastName = t('profile.lastNameRequired');

    (['linkedin', 'github', 'website'] as ProfileLinkField[]).forEach((field) => {
      const result = checkProfileLink(field, profile[field] ?? '');
      if (result.issue) errors[field] = linkErrorMessage(result.issue);
      else normalized[field] = result.value;
    });

    setLinkErrors(errors);
    setNameErrors(nextNameErrors);
    if (nextNameErrors.firstName || nextNameErrors.lastName) return;
    if (Object.keys(errors).length > 0) {
      toast.error(t('profile.fixLinks'));
      return;
    }

    setProfile(normalized);
    profileMutation.mutate(normalized);
  };

  const handlePreferencesSave = () => {
    preferencesMutation.mutate(preferences);
  };

  // The confirmation word is localized per language (F6) — a non-English user
  // shouldn't have to type the English "DELETE". Case-insensitive + trimmed.
  const deleteKeyword = t('account.deleteKeyword');
  const deleteConfirmed =
    deleteConfirmText.trim().toLowerCase() === deleteKeyword.trim().toLowerCase();

  const handleDeleteAccount = () => {
    if (deleteConfirmed) {
      deleteMutation.mutate();
    }
  };

  const handleSendPasswordReset = async () => {
    if (!user?.email || sendingReset) return;
    setSendingReset(true);
    try {
      // The signed-in endpoint, unlike the anonymous forgot-password one,
      // reports a failed email — so the error below is real, not a guess.
      await resetOwnPassword();
      setPasswordResetSent(true);
      toast.success(t('account.passwordResetEmailSent'));
    } catch (error) {
      toast.error(formatApiError(error, t('account.passwordResetFailed')));
    } finally {
      setSendingReset(false);
    }
  };

  const languageOptions = [
    { value: Locale.EN, label: t('preferences.languages.en') },
    { value: Locale.ES, label: t('preferences.languages.es') },
    { value: Locale.FR, label: t('preferences.languages.fr') },
    { value: Locale.DE, label: t('preferences.languages.de') },
    { value: Locale.AR, label: t('preferences.languages.ar') },
    { value: Locale.UR, label: t('preferences.languages.ur') },
  ];

  const themeOptions = [
    { value: Theme.LIGHT, label: t('preferences.themeLight') },
    { value: Theme.DARK, label: t('preferences.themeDark') },
    { value: Theme.SYSTEM, label: t('preferences.themeSystem') },
  ];

  return (
    <div className="space-y-6">
      {/* Avatar Section */}
      <Card>
        <div className="flex flex-col items-center gap-6 sm:flex-row">
          <div className="relative">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-brand-100 dark:bg-brand-900">
              {previewUrl || user?.photoURL ? (
                <img
                  src={previewUrl || user!.photoURL!}
                  alt={user?.displayName || t('avatar.alt')}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-2xl font-bold text-brand-600 dark:text-brand-400">
                  {user?.displayName?.charAt(0)?.toUpperCase() || '?'}
                </span>
              )}
              {uploading && (
                <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                  <Loader2 className="h-6 w-6 animate-spin text-white" />
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              aria-label={t('avatar.change')}
              className="absolute -bottom-1 -end-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-brand-600 text-white shadow-sm transition-colors hover:bg-brand-700 disabled:opacity-60 dark:border-stone-800"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
              className="hidden"
              onChange={handleAvatarChange}
            />
          </div>
          <div className="text-center sm:text-start">
            <h2 className="text-lg font-semibold text-stone-900 dark:text-white">
              {user?.displayName || t('profile.unnamed')}
            </h2>
            <p className="break-all text-sm text-stone-500 dark:text-stone-400">{user?.email}</p>
            {user?.photoURL && !uploading && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                className="mt-2 text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400"
              >
                {t('avatar.remove')}
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Profile Information */}
      <Card>
        <h3 className="mb-6 text-lg font-semibold text-stone-900 dark:text-white">
          {t('profile.title')}
        </h3>
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Input
              id="firstName"
              label={t('profile.firstName')}
              value={profile.firstName}
              onChange={(e) => {
                setProfile((p) => ({ ...p, firstName: e.target.value }));
                setNameErrors((errs) => ({ ...errs, firstName: undefined }));
              }}
              error={nameErrors.firstName}
              placeholder={t('profile.firstNamePlaceholder')}
            />
            <Input
              id="lastName"
              label={t('profile.lastName')}
              value={profile.lastName}
              onChange={(e) => {
                setProfile((p) => ({ ...p, lastName: e.target.value }));
                setNameErrors((errs) => ({ ...errs, lastName: undefined }));
              }}
              error={nameErrors.lastName}
              placeholder={t('profile.lastNamePlaceholder')}
            />
          </div>
          <Input
            id="headline"
            label={t('profile.headline')}
            value={profile.headline}
            onChange={(e) => setProfile((p) => ({ ...p, headline: e.target.value }))}
            placeholder={t('profile.headlinePlaceholder')}
            // Free text may be in either script; let the browser pick per value.
            dir="auto"
          />
          <div className="space-y-1.5">
            <label
              htmlFor="bio"
              className="block text-sm font-medium text-stone-700 dark:text-stone-300"
            >
              {t('profile.bio')}
            </label>
            <textarea
              id="bio"
              rows={4}
              className="input-field resize-none"
              dir="auto"
              value={profile.bio}
              onChange={(e) => setProfile((p) => ({ ...p, bio: e.target.value }))}
              placeholder={t('profile.bioPlaceholder')}
            />
          </div>
          <Input
            id="location"
            label={t('profile.location')}
            value={profile.location}
            onChange={(e) => setProfile((p) => ({ ...p, location: e.target.value }))}
            placeholder={t('profile.locationPlaceholder')}
            dir="auto"
          />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Input
              id="linkedin"
              label={t('profile.linkedin')}
              value={profile.linkedin}
              // Clear the error as soon as the field is touched — leaving a stale
              // message under a field the user is actively fixing reads as the
              // fix not having worked.
              onChange={(e) => {
                setProfile((p) => ({ ...p, linkedin: e.target.value }));
                setLinkErrors((errs) => ({ ...errs, linkedin: undefined }));
              }}
              error={linkErrors.linkedin}
              placeholder="https://linkedin.com/in/username"
              // URLs are left-to-right; in /ar and /ur they otherwise render
              // mirrored ("/https://example.org").
              dir="ltr"
              inputMode="url"
            />
            <Input
              id="github"
              label={t('profile.github')}
              value={profile.github}
              onChange={(e) => {
                setProfile((p) => ({ ...p, github: e.target.value }));
                setLinkErrors((errs) => ({ ...errs, github: undefined }));
              }}
              error={linkErrors.github}
              placeholder="https://github.com/username"
              dir="ltr"
              inputMode="url"
            />
          </div>
          <Input
            id="website"
            label={t('profile.website')}
            value={profile.website}
            onChange={(e) => {
              setProfile((p) => ({ ...p, website: e.target.value }));
              setLinkErrors((errs) => ({ ...errs, website: undefined }));
            }}
            error={linkErrors.website}
            placeholder="https://yoursite.com"
            dir="ltr"
            inputMode="url"
          />
          <div className="flex justify-end">
            <Button
              onClick={handleProfileSave}
              loading={profileMutation.isPending}
              icon={<Save className="h-4 w-4" />}
            >
              {t('profile.save')}
            </Button>
          </div>
        </div>
      </Card>

      {/* Preferences */}
      <Card>
        <h3 className="mb-6 text-lg font-semibold text-stone-900 dark:text-white">
          {t('preferences.title')}
        </h3>
        <div className="space-y-6">
          <div
            className="flex flex-col gap-3 border-b border-stone-200 pb-6 sm:flex-row sm:items-center sm:justify-between dark:border-stone-700"
            data-tour={TOUR_TARGETS.settings}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 dark:bg-brand-900/30">
                <RotateCcw className="h-5 w-5 text-brand-600 dark:text-brand-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">{tTour('replay')}</p>
                <p className="text-xs text-stone-500 dark:text-stone-400">{tTour('replayDescription')}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 self-start sm:self-auto"
              onClick={replayTour}
            >
              {tTour('replay')}
            </Button>
          </div>

          {/* Language */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 dark:bg-brand-900/30">
                <Globe className="h-5 w-5 text-brand-600 dark:text-brand-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">
                  {t('preferences.language')}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('preferences.languageDescription')}
                </p>
              </div>
            </div>
            <select
              aria-label={t('preferences.language')}
              value={preferences.language}
              disabled={languageMutation.isPending}
              onChange={(e) => {
                const next = e.target.value as Locale;
                setPreferences((p) => ({ ...p, language: next }));
                if (next !== uiLocale) languageMutation.mutate(next);
              }}
              className="input-field w-full sm:w-44"
            >
              {languageOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {/* Theme */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-stone-100 dark:bg-stone-800">
                <Palette className="h-5 w-5 text-stone-600 dark:text-stone-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">
                  {t('preferences.theme')}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('preferences.themeDescription')}
                </p>
              </div>
            </div>
            <select
              aria-label={t('preferences.theme')}
              value={preferences.theme}
              onChange={(e) => {
                const next = e.target.value as Theme;
                setPreferences((p) => ({ ...p, theme: next }));
                // Apply immediately: the page and the header toggle both read
                // ThemeProvider, so they stay in sync the moment you pick.
                // Saving still persists the choice to the account.
                setTheme(next);
              }}
              className="input-field w-full sm:w-44"
            >
              {themeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {/* Email Notifications */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-stone-100 dark:bg-stone-800">
                <Bell className="h-5 w-5 text-stone-600 dark:text-stone-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">
                  {t('preferences.emailNotifications')}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('preferences.emailNotificationsDescription')}
                </p>
              </div>
            </div>
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                aria-label={t('preferences.emailNotifications')}
                checked={preferences.emailNotifications}
                onChange={(e) =>
                  setPreferences((p) => ({ ...p, emailNotifications: e.target.checked }))
                }
                className="peer sr-only"
              />
              <div className="peer h-6 w-11 rounded-full bg-stone-200 after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-stone-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-brand-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 rtl:peer-checked:after:-translate-x-full dark:border-stone-600 dark:bg-stone-700 dark:peer-focus:ring-brand-800" />
            </label>
          </div>

          {/* Marketing Emails */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-stone-100 dark:bg-stone-800">
                <Megaphone className="h-5 w-5 text-stone-600 dark:text-stone-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">
                  {t('preferences.marketingEmails')}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('preferences.marketingEmailsDescription')}
                </p>
              </div>
            </div>
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                aria-label={t('preferences.marketingEmails')}
                checked={preferences.marketingEmails}
                onChange={(e) =>
                  setPreferences((p) => ({ ...p, marketingEmails: e.target.checked }))
                }
                className="peer sr-only"
              />
              <div className="peer h-6 w-11 rounded-full bg-stone-200 after:absolute after:start-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-stone-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-brand-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-brand-300 rtl:peer-checked:after:-translate-x-full dark:border-stone-600 dark:bg-stone-700 dark:peer-focus:ring-brand-800" />
            </label>
          </div>

          <div className="flex justify-end border-t border-stone-200 pt-4 dark:border-stone-700">
            <Button
              onClick={handlePreferencesSave}
              loading={preferencesMutation.isPending}
              icon={<Save className="h-4 w-4" />}
            >
              {t('preferences.save')}
            </Button>
          </div>
        </div>
      </Card>

      {/* Account */}
      <Card>
        <h3 className="mb-6 text-lg font-semibold text-stone-900 dark:text-white">
          {t('account.title')}
        </h3>
        <div className="space-y-5">
          {/* Email */}
          <Input
            id="email"
            label={t('account.email')}
            value={user?.email || ''}
            dir="ltr"
            readOnly
            hint={t('account.emailHint')}
          />

          {/* Change Password */}
          <div className="flex items-center justify-between rounded-lg border border-stone-200 p-4 dark:border-stone-700">
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 text-stone-400" />
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">
                  {t('account.password')}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('account.passwordDescription')}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowPasswordModal(true)}
            >
              {t('account.changePassword')}
            </Button>
          </div>

          {/* Download my data (Right to Access / Portability) */}
          <div className="flex flex-col gap-3 rounded-lg border border-stone-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-stone-700">
            <div className="flex items-start gap-3">
              <Download className="mt-0.5 h-5 w-5 shrink-0 text-stone-400" />
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">
                  {t('account.dataTitle')}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('account.downloadDataDescription')}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 self-start sm:self-auto"
              loading={downloadingData}
              onClick={handleDownloadData}
              icon={<Download className="h-4 w-4" />}
            >
              {downloadingData ? t('account.downloadDataPreparing') : t('account.downloadData')}
            </Button>
          </div>

          {/* Sign out of all devices. Deliberately NOT an "active sessions"
              table: Firebase Auth exposes no per-device session list, so the
              only honest offer is revoking every session at once. */}
          <div className="flex flex-col gap-3 rounded-lg border border-stone-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-stone-700">
            <div className="flex items-start gap-3">
              <LogOut className="mt-0.5 h-5 w-5 shrink-0 text-stone-400" />
              <div>
                <p className="text-sm font-medium text-stone-900 dark:text-white">
                  {t('account.signOutEverywhereTitle')}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('account.signOutEverywhereDescription')}
                </p>
                <p className="mt-1 text-xs text-stone-400 dark:text-stone-500">
                  {t('account.signOutEverywhereNote')}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 self-start sm:self-auto"
              onClick={() => setShowSignOutAllModal(true)}
            >
              {t('account.signOutEverywhereAction')}
            </Button>
          </div>

          {/* Danger Zone */}
          <div className="rounded-lg border border-red-200 p-4 dark:border-red-900/50">
            <h4 className="mb-2 text-sm font-semibold text-red-600 dark:text-red-400">
              {t('account.dangerZone')}
            </h4>
            <p className="mb-4 text-sm text-stone-600 dark:text-stone-400">
              {t('account.deleteDescription')}
            </p>
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={() => setShowDeleteModal(true)}
            >
              {t('account.deleteAccount')}
            </Button>
          </div>
        </div>
      </Card>

      {/* Delete Account Modal */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setDeleteConfirmText('');
        }}
        title={t('account.deleteModalTitle')}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {t('account.deleteModalDescription')}
          </p>
          <Input
            id="deleteConfirm"
            label={t('account.deleteModalLabel', { keyword: deleteKeyword })}
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder={deleteKeyword}
          />
          <div className="flex justify-end gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                setShowDeleteModal(false);
                setDeleteConfirmText('');
              }}
            >
              {t('account.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={handleDeleteAccount}
              disabled={!deleteConfirmed}
              loading={deleteMutation.isPending}
            >
              {t('account.confirmDelete')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Sign Out Everywhere Modal */}
      <Modal
        isOpen={showSignOutAllModal}
        onClose={() => setShowSignOutAllModal(false)}
        title={t('account.signOutEverywhereConfirmTitle')}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {t('account.signOutEverywhereConfirmBody')}
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowSignOutAllModal(false)}>
              {t('account.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={signOutEverywhereMutation.isPending}
              onClick={() => signOutEverywhereMutation.mutate()}
            >
              {t('account.signOutEverywhereAction')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        isOpen={showPasswordModal}
        onClose={() => {
          setShowPasswordModal(false);
          setPasswordResetSent(false);
        }}
        title={t('account.changePasswordTitle')}
        size="sm"
      >
        <div className="space-y-4">
          {passwordResetSent ? (
            <div className="text-center py-6">
              <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-stone-900 dark:text-white">{t('account.checkYourEmail')}</h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
                {t('account.passwordResetSentTo', { email: user?.email })}
              </p>
              <Button
                variant="primary"
                className="mt-6"
                onClick={() => {
                  setShowPasswordModal(false);
                  setPasswordResetSent(false);
                }}
              >
                {t('account.done')}
              </Button>
            </div>
          ) : (
            <>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {t('account.passwordResetDesc')}
              </p>
              <div className="flex justify-end gap-3">
                <Button
                  variant="secondary"
                  onClick={() => setShowPasswordModal(false)}
                >
                  {t('account.cancel')}
                </Button>
                <Button
                  variant="primary"
                  loading={sendingReset}
                  disabled={sendingReset}
                  onClick={handleSendPasswordReset}
                >
                  {t('account.sendResetLink')}
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
