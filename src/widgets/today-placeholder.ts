import type { TodayWidgetProps } from './today-props';

/** Shown in the widget gallery and before the app has sent anything. */
export const PLACEHOLDER: TodayWidgetProps = {
  name: 'Lotling',
  day: 'Today',
  net: '$0.00',
  tone: 'flat',
  trades: 'Open Lotling to start',
  room: '',
  used: -1,
  cooldown: '',
  cooldownStart: 0,
  cooldownEnd: 0,
  cooldownLine: '',
  mood: 'Lotling is calm',
  hidden: false,
};
