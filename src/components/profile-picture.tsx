import { Image } from 'expo-image';
import { useState } from 'react';

import { MascotAvatar } from '@/components/mascot';
import { useAuth } from '@/lib/auth';
import { useAvatar, useGame, useMood } from '@/lib/avatar';
import { displayName, fallbackName, photoUrl, profileOf } from '@/lib/profile';
import { usePalette } from '@/lib/theme';

/** The signed-in person's profile, as shown: their name (or the fallback) and photo. */
export function useProfile() {
  const user = useAuth((s) => s.session?.user ?? null);
  const own = profileOf(user);
  return {
    user,
    /** The name to show. */
    name: displayName(user),
    /** The name they chose, or null. */
    ownName: own.name,
    /** What shows when they haven't chosen a name. */
    fallback: fallbackName(user),
    email: user?.email ?? null,
    photo: own.photo,
  };
}

/**
 * Their profile photo, round. Until they add one (or while it can't load), their avatar in its
 * level ring stands in.
 */
export function ProfilePicture({ size, animate = false }: { size: number; animate?: boolean }) {
  const p = usePalette();
  const { photo, name } = useProfile();
  const look = useAvatar((s) => s.look);
  const { level } = useGame();
  const mood = useMood();
  const [failed, setFailed] = useState<string | null>(null);

  if (!photo || failed === photo) {
    return <MascotAvatar look={look} level={level.level} mood={mood} size={size} showLevel={false} animate={animate} />;
  }
  return (
    <Image
      source={{ uri: photoUrl(photo) }}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.sunken }}
      contentFit="cover"
      cachePolicy="memory-disk"
      transition={150}
      accessibilityLabel={`${name}’s profile photo`}
      onError={() => setFailed(photo)}
    />
  );
}
