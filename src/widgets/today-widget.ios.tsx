import { AccessoryWidgetBackground, Gauge, HStack, ProgressView, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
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
 * The iOS widget. Home Screen: today's P&L, room left before the loss limit and a live countdown
 * while a cooldown runs; the medium size adds this week as bars and the top insight (or, from
 * 3 PM, what's left to tag or review). Lock Screen: the same day in a line, a ring of the loss
 * limit used, or a short card. Runs inside the widget, not the app, so everything it uses is
 * defined in this function (see expo-widgets).
 */
function TodayWidget(props: TodayWidgetProps, environment: WidgetEnvironment) {
  'widget';
  const surface = '#151517';
  const raised = '#2C2C30';
  const ink = '#F4F4F5';
  const muted = '#8D8D94';
  const gain = '#2FD27F';
  const loss = '#F2566B';
  const warn = '#F5B54A';
  const family = environment.widgetFamily ?? 'systemSmall';
  const toneColor = (tone: string) => (tone === 'gain' ? gain : tone === 'loss' ? loss : tone === 'flat' ? ink : muted);
  // A tap opens the Calendar when there's something to tag or review there, else the Overview.
  const link = widgetURL(props.nudge ? 'pnltracker://calendar' : 'pnltracker://');
  const small = (color: string, strong = false) => [font({ size: 12, weight: strong ? 'semibold' : 'medium' }), foregroundStyle(color), lineLimit(1), minimumScaleFactor(0.8)];

  // Lock Screen. The system tints these, so they lean on weight and shape rather than colour.
  const lockScreen = [containerBackground('clear', 'widget'), link];
  if (family === 'accessoryInline') {
    const money = !props.hidden && props.trades !== 'No trades yet';
    // Redacted while the phone is locked, like the other Lock Screen figures.
    return (
      <Text modifiers={money ? [...lockScreen, privacySensitive()] : lockScreen}>
        {props.hidden ? props.name : money ? `${props.net} today` : 'No trades yet today'}
      </Text>
    );
  }
  if (family === 'accessoryCircular') {
    if (props.used >= 0 && !props.hidden) {
      return (
        <Gauge
          value={props.used}
          modifiers={[gaugeStyle('circularCapacity'), ...lockScreen]}
          currentValueLabel={<Text modifiers={[font({ size: 14, weight: 'bold', design: 'rounded' }), minimumScaleFactor(0.5), privacySensitive()]}>{props.netShort}</Text>}>
          <Text>Limit</Text>
        </Gauge>
      );
    }
    return (
      <ZStack modifiers={lockScreen}>
        <AccessoryWidgetBackground />
        <VStack spacing={0}>
          <Text modifiers={[font({ size: 15, weight: 'bold', design: 'rounded' }), lineLimit(1), minimumScaleFactor(0.5), privacySensitive()]}>
            {props.hidden ? props.name : props.netShort}
          </Text>
          {!props.hidden && <Text modifiers={[font({ size: 10 })]}>today</Text>}
        </VStack>
      </ZStack>
    );
  }
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={1} modifiers={lockScreen}>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), lineLimit(1)]}>{props.hidden ? props.name : `Today · ${props.trades}`}</Text>
        <Text modifiers={[font({ size: 22, weight: 'bold', design: 'rounded' }), monospacedDigit(), lineLimit(1), minimumScaleFactor(0.6), privacySensitive()]}>
          {props.hidden ? 'Locked' : props.net}
        </Text>
        {/* "$280.00 to your limit" is money too, so it's redacted while locked. */}
        <Text
          modifiers={
            !props.hidden && !props.cooldownLine && !props.nudge && props.room
              ? [font({ size: 12 }), lineLimit(1), privacySensitive()]
              : [font({ size: 12 }), lineLimit(1)]
          }>
          {props.hidden ? 'Open the app to see today' : props.cooldownLine || props.nudge || props.room || props.mood}
        </Text>
      </VStack>
    );
  }

  // Home Screen.
  const medium = family === 'systemMedium';
  const root = [containerBackground(surface, 'widget'), link];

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
          <Text modifiers={small(muted)}>Back fresh tomorrow</Text>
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

  const Today = () => (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={small(muted)}>{props.day}</Text>
      <Text
        modifiers={[
          font({ size: medium ? 32 : 28, weight: 'bold', design: 'rounded' }),
          monospacedDigit(),
          foregroundStyle(toneColor(props.tone)),
          lineLimit(1),
          minimumScaleFactor(0.5),
          privacySensitive(),
        ]}>
        {props.net}
      </Text>
      {/* The small size has no room for the nudge anywhere else, so it takes the trade count's line. */}
      {!medium && props.nudge ? <Text modifiers={small(ink, true)}>{props.nudge}</Text> : <Text modifiers={small(muted)}>{props.trades}</Text>}
      <Spacer />
      <Footer />
    </VStack>
  );

  if (!medium) {
    return (
      <VStack alignment="leading" modifiers={root}>
        <Today />
      </VStack>
    );
  }

  return (
    <HStack alignment="top" spacing={14} modifiers={root}>
      <Today />
      <Spacer />
      <VStack alignment="leading" spacing={6} modifiers={[frame({ width: 140 })]}>
        <HStack>
          <Text modifiers={small(muted)}>This week</Text>
          <Spacer />
          <Text modifiers={[...small(toneColor(props.weekTone), true), monospacedDigit(), privacySensitive()]}>{props.weekNet}</Text>
        </HStack>
        <HStack alignment="bottom" spacing={10}>
          {props.week.map((c, i) => (
            <VStack key={i} spacing={3}>
              <RoundedRectangle
                cornerRadius={3}
                modifiers={[frame({ width: 16, height: 3 + c.h * 30 }), foregroundStyle(c.tone === 'none' ? raised : toneColor(c.tone))]}
              />
              <Text modifiers={[font({ size: 10, weight: c.today ? 'bold' : 'regular' }), foregroundStyle(c.today ? ink : muted)]}>{c.d}</Text>
            </VStack>
          ))}
        </HStack>
        <Spacer />
        <Text modifiers={[font({ size: 11, weight: props.nudge ? 'semibold' : 'regular' }), foregroundStyle(props.nudge ? ink : muted), lineLimit(2), minimumScaleFactor(0.85)]}>
          {props.nudge || props.insight || props.mood}
        </Text>
      </VStack>
    </HStack>
  );
}

export default createWidget('LotlingToday', TodayWidget, PLACEHOLDER);
