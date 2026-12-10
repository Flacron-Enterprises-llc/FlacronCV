'use client';

import { useEffect, useState } from 'react';

interface UserAvatarProps {
  photoURL?: string | null;
  /** Shown (first letter) when there is no photo or it fails to load. */
  name: string;
  className?: string;
  initialClassName?: string;
}

/**
 * The account photo from Settings, or the name's first letter.
 *
 * A broken or expired photo URL falls back to the letter instead of showing a
 * broken-image icon; a new URL (a fresh upload) gets a fresh attempt.
 */
export default function UserAvatar({ photoURL, name, className = '', initialClassName = '' }: UserAvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photoURL]);
  const initial = name.trim()[0]?.toUpperCase() || 'U';
  const showPhoto = !!photoURL && !failed;

  return (
    <div className={`flex items-center justify-center overflow-hidden rounded-full ${className}`}>
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- Storage URLs; next/image would need every bucket host configured.
        <img
          src={photoURL!}
          alt=""
          className="h-full w-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          data-testid="user-avatar-photo"
        />
      ) : (
        <span className={initialClassName} data-testid="user-avatar-initial">{initial}</span>
      )}
    </div>
  );
}
