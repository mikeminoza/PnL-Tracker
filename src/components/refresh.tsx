import { RefreshControl } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useTrades } from '@/lib/store';
import { usePalette } from '@/lib/theme';

/** Pull-to-refresh that re-downloads the user's trades, e.g. after logging some on another device. */
export function useTradeRefresh() {
  const p = usePalette();
  const refreshing = useTrades((s) => s.status === 'loading' && s.trades.length > 0);
  const userId = useAuth((s) => s.session?.user.id);
  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => {
        if (userId) useTrades.getState().syncFor(userId);
      }}
      tintColor={p.muted}
      colors={[p.accent]}
    />
  );
}
