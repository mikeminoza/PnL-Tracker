import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  privacySensitive,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import { PLACEHOLDER } from './today-placeholder';
import type { TodayWidgetProps } from './today-props';

/**
 * The iOS home-screen widget: today's P&L, how much room is left before the loss limit, and a
 * live countdown while a cooldown runs. Runs inside the widget, not the app, so everything it
 * uses is defined in this function (see expo-widgets).
 */
function TodayWidget(props: TodayWidgetProps, environment: WidgetEnvironment) {
  'widget';
  const surface = '#151517';
  const ink = '#F4F4F5';
  const muted = '#8D8D94';
  const gain = '#2FD27F';
  const loss = '#F2566B';
  const warn = '#F5B54A';
  const medium = environment.widgetFamily === 'systemMedium';
  const root = [containerBackground(surface, 'widget'), widgetURL('pnltracker://')];
  const small = (color: string) => [font({ size: 12, weight: 'medium' }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.8)];

  if (props.hidden) {
    return (
      <VStack alignment="leading" spacing={4} modifiers={root}>
        <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(ink)]}>{props.name}</Text>
        <Spacer />
        <Text modifiers={small(muted)}>Locked. Open the app to see today.</Text>
      </VStack>
    );
  }

  const Footer = () => {
    if (props.cooldown === 'tilt') {
      return (
        <VStack alignment="leading" spacing={4}>
          <HStack>
            <Text modifiers={small(warn)}>Cooldown</Text>
            <Spacer />
            <Text date={new Date(props.cooldownEnd)} dateStyle="timer" modifiers={[...small(warn), monospacedDigit()]} />
          </HStack>
          <ProgressView
            timerInterval={{ lower: new Date(props.cooldownStart), upper: new Date(props.cooldownEnd) }}
            countsDown
            modifiers={[tint(warn)]}>
            <Text modifiers={small(muted)}>{props.cooldownLine}</Text>
          </ProgressView>
        </VStack>
      );
    }
    if (props.cooldown === 'limit') {
      return (
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={small(loss)}>{props.cooldownLine}</Text>
          <Text modifiers={small(muted)}>{medium ? `${props.mood}. Back fresh tomorrow.` : 'Back fresh tomorrow'}</Text>
        </VStack>
      );
    }
    if (props.used >= 0) {
      return (
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={small(props.used >= 1 ? loss : muted)}>{props.room}</Text>
          <ProgressView value={props.used} modifiers={[tint(props.used >= 0.75 ? loss : props.used >= 0.4 ? warn : muted)]} />
        </VStack>
      );
    }
    return <Text modifiers={small(muted)}>{props.room || props.mood}</Text>;
  };

  return (
    <VStack alignment="leading" spacing={2} modifiers={root}>
      <Text modifiers={small(muted)}>{medium ? `${props.mood} · ${props.day}` : props.day}</Text>
      <Text
        modifiers={[
          font({ size: medium ? 34 : 28, weight: 'bold', design: 'rounded' }),
          monospacedDigit(),
          foregroundStyle(props.tone === 'gain' ? gain : props.tone === 'loss' ? loss : ink),
          lineLimit(1),
          minimumScaleFactor(0.5),
          privacySensitive(),
        ]}>
        {props.net}
      </Text>
      <Text modifiers={small(muted)}>{props.trades}</Text>
      <Spacer />
      <Footer />
    </VStack>
  );
}

export default createWidget('LotlingToday', TodayWidget, PLACEHOLDER);
