import { Box, Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import { PLACEHOLDER } from './today-placeholder';
import type { TodayWidgetProps } from './today-props';

/**
 * The Android home-screen widget: today's P&L, this week as bars, room left before the loss limit,
 * and any cooldown. Android widgets don't play out a timeline, so the cooldown shows its end time
 * rather than a countdown. Runs inside the widget, not the app, so everything it uses is defined
 * in here.
 *
 * Android widgets take only some modifiers (padding, size, fill, background, corner radius); `weight`
 * is ignored. So the footer isn't pushed down by a spacer: it sits in a full-size box aligned to the
 * bottom, laid over the top content.
 */
function TodayWidget(props: TodayWidgetProps) {
  'widget';
  const surface = '#151517';
  const raised = '#2C2C30';
  const ink = '#F4F4F5';
  const muted = '#8D8D94';
  const gain = '#2FD27F';
  const loss = '#F2566B';
  const warn = '#F5B54A';
  const toneColor = (tone: string) => (tone === 'gain' ? gain : tone === 'loss' ? loss : tone === 'flat' ? ink : raised);
  const root = [fillMaxSize(), cornerRadius(20), background(surface), paddingAll(12)];

  if (props.hidden) {
    return (
      <Box contentAlignment="topStart" modifiers={root}>
        <Text color={ink} style={{ fontSize: 15, fontWeight: 'bold' }}>
          {props.name}
        </Text>
        <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
          <Text color={muted} style={{ fontSize: 12 }} maxLines={2}>
            Locked. Open the app to see today.
          </Text>
        </Box>
      </Box>
    );
  }

  const footerColor = props.cooldown === 'tilt' ? warn : props.cooldown === 'limit' || props.used >= 1 ? loss : muted;
  const footer = props.cooldownLine || props.room || props.mood;
  const showBar = !props.cooldown && props.used >= 0;
  const barColor = props.used >= 0.75 ? loss : props.used >= 0.4 ? warn : muted;

  return (
    <Box contentAlignment="topStart" modifiers={root}>
      <Column>
        <Text color={muted} style={{ fontSize: 12 }} maxLines={1}>
          {props.day}
        </Text>
        <Text color={toneColor(props.tone)} style={{ fontSize: 26, fontWeight: 'bold' }} maxLines={1}>
          {props.net}
        </Text>
        {props.nudge ? (
          <Text color={ink} style={{ fontSize: 12, fontWeight: '600' }} maxLines={1}>
            {props.nudge}
          </Text>
        ) : (
          <Text color={muted} style={{ fontSize: 12 }} maxLines={1}>
            {props.trades}
          </Text>
        )}
        <Spacer modifiers={[height(6)]} />
        <Row verticalAlignment="bottom">
          {props.week.map((c, i) => (
            <Row key={i} verticalAlignment="bottom">
              <Column horizontalAlignment="center">
                <Box modifiers={[width(12), height(2 + Math.round(c.h * 12)), cornerRadius(2), background(c.tone === 'none' ? raised : toneColor(c.tone))]} />
                <Text color={c.today ? ink : muted} style={{ fontSize: 10, fontWeight: c.today ? 'bold' : 'normal' }}>
                  {c.d}
                </Text>
              </Column>
              {i < props.week.length - 1 && <Spacer modifiers={[width(6)]} />}
            </Row>
          ))}
        </Row>
      </Column>
      <Box contentAlignment="bottomStart" modifiers={[fillMaxSize()]}>
        <Column modifiers={[fillMaxWidth()]}>
          <Text color={footerColor} style={{ fontSize: 12, fontWeight: '600' }} maxLines={1}>
            {footer}
          </Text>
          {showBar && (
            <>
              <Spacer modifiers={[height(4)]} />
              <LinearProgressIndicator progress={props.used} color={barColor} trackColor={raised} modifiers={[fillMaxWidth(), height(4)]} />
            </>
          )}
        </Column>
      </Box>
    </Box>
  );
}

export default createWidget('LotlingToday', TodayWidget, PLACEHOLDER);
