import { useState } from 'react';
import { RefreshControl } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useTrades } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/**
 * Pull-to-refresh that re-downloads the user's trades, e.g. after logging some on another device.
 * The spinner stays until the download is done; if it fails, the sync strip says why.
 */
export function useTradeRefresh() {
  const p = usePalette();
  const [pulled, setPulled] = useState(false);
  const userId = useAuth((s) => s.session?.user.id);
  return (
    <RefreshControl
      refreshing={pulled}
      onRefresh={() => {
        if (!userId) return;
        setPulled(true);
        void useTrades
          .getState()
          .syncFor(userId, { full: true })
          .finally(() => setPulled(false));
      }}
      tintColor={p.muted}
      colors={[p.accent]}
    />
  );
}
