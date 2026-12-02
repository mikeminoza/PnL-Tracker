import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAvatar, useCooldown } from '@/lib/avatar';
import { COOLDOWN_MS, COOLDOWN_TAG, timeLeft, type Cooldown } from '@/lib/cooldown';
import { formatMoney } from '@/lib/format';
import { useTrades } from '@/lib/store';
import { Radius, Space, alpha, usePalette } from '@/lib/theme';

import { Card, Txt } from './ui';

/** Now, refreshed every 15 seconds while a cooldown is on screen, for its countdown. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    // Catch up at once in case the clock sat still while nothing was running.
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active]);
  return now;
}

export const clockTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** What a cooldown asks of the person, as one or two sentences. */
export function cooldownReason(c: Cooldown, limit: number | null): string {
  if (c.kind === 'limit') return `You’re past your ${limit !== null ? formatMoney(limit) + ' ' : ''}daily loss limit. Done for today.`;
  return `${c.losses} losses in a row. Step away until ${clockTime(c.end)}.`;
}

/** Shown on the Overview while a cooldown runs: why, how long is left, and what happens to trades taken meanwhile. */
export function CooldownCard() {
  const cooldown = useCooldown();
  if (!cooldown) return null;
  return <CooldownBody cooldown={cooldown} />;
}

function CooldownBody({ cooldown }: { cooldown: Cooldown }) {
  const p = usePalette();
  const now = useNow(true);
  const limit = useTrades((s) => s.settings.dailyLossLimit);
  const name = useAvatar((s) => s.look.name);
  const left = timeLeft(cooldown, now);
  const remaining = cooldown.kind === 'tilt' ? Math.max(0, Math.min(1, (cooldown.end - now) / COOLDOWN_MS)) : 1;
  const tone = cooldown.kind === 'limit' ? p.loss : p.warn;

  return (
    <View accessible accessibilityLabel={`Cooldown, ${cooldown.kind === 'limit' ? 'until tomorrow' : left}. ${cooldownReason(cooldown, limit)}`}>
    <Card style={[styles.card, { borderColor: alpha(tone, 0.55) }]}>
      <View style={styles.head}>
        <Txt variant="bodyStrong" style={styles.flex}>
          {cooldown.kind === 'limit' ? `${name} is done for today` : `${name} is taking 15`}
        </Txt>
        <View style={[styles.chip, { backgroundColor: alpha(tone, 0.14) }]}>
          <Txt variant="tiny" color={tone}>
            {cooldown.kind === 'limit' ? 'Until tomorrow' : left}
          </Txt>
        </View>
      </View>
      {cooldown.kind === 'tilt' && (
        <View style={[styles.track, { backgroundColor: p.sunken }]}>
          <View style={[styles.fill, { width: `${remaining * 100}%`, backgroundColor: tone }]} />
        </View>
      )}
      <Txt variant="small" color={p.ink}>
        {cooldownReason(cooldown, limit)} Trades you log {cooldown.kind === 'limit' ? 'today' : 'before then'} get tagged “{COOLDOWN_TAG}”, so you can
        see what trading through a break costs.
      </Txt>
    </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: Space.lg,
    gap: Space.sm,
    borderWidth: 1,
    marginBottom: Space.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  flex: {
    flex: 1,
  },
  chip: {
    paddingHorizontal: Space.sm,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
});
