import { Column, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, paddingAll, weight } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import { PLACEHOLDER } from './today-placeholder';
import type { TodayWidgetProps } from './today-props';

/**
 * The Android home-screen widget: today's P&L, room left before the loss limit, and any cooldown.
 * Android widgets don't play out a timeline, so the cooldown shows its end time rather than a
 * countdown. Runs inside the widget, not the app, so everything it uses is defined in here.
 */
function TodayWidget(props: TodayWidgetProps) {
  'widget';
  const surface = '#151517';
  const ink = '#F4F4F5';
  const muted = '#8D8D94';
  const gain = '#2FD27F';
  const loss = '#F2566B';
  const warn = '#F5B54A';
  const root = [fillMaxSize(), cornerRadius(20), background(surface), paddingAll(14)];

  if (props.hidden) {
    return (
      <Column modifiers={root}>
        <Text color={ink} style={{ fontSize: 15, fontWeight: 'bold' }}>
          {props.name}
        </Text>
        <Spacer modifiers={[weight(1)]} />
        <Text color={muted} style={{ fontSize: 12 }} maxLines={2}>
          Locked. Open the app to see today.
        </Text>
      </Column>
    );
  }

  const footerColor = props.cooldown === 'tilt' ? warn : props.cooldown === 'limit' || props.used >= 1 ? loss : muted;
  const footer = props.cooldownLine || props.room || props.mood;

  return (
    <Column modifiers={root}>
      <Text color={muted} style={{ fontSize: 12 }} maxLines={1}>
        {props.day}
      </Text>
      <Text color={props.tone === 'gain' ? gain : props.tone === 'loss' ? loss : ink} style={{ fontSize: 26, fontWeight: 'bold' }} maxLines={1}>
        {props.net}
      </Text>
      <Text color={muted} style={{ fontSize: 12 }} maxLines={1}>
        {props.trades}
      </Text>
      <Spacer modifiers={[weight(1)]} />
      <Text color={footerColor} style={{ fontSize: 12, fontWeight: '600' }} maxLines={2}>
        {footer}
      </Text>
    </Column>
  );
}

export default createWidget('LotlingToday', TodayWidget, PLACEHOLDER);
