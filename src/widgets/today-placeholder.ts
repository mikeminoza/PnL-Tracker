import type { TodayWidgetProps } from './today-props';

/** Shown in the widget gallery and before the app has sent anything. */
export const PLACEHOLDER: TodayWidgetProps = {
  name: 'Lotling',
  day: 'Today',
  net: '$0.00',
  netShort: '0',
  tone: 'flat',
  trades: 'Open Lotling to start',
  room: '',
  used: -1,
  cooldown: '',
  cooldownStart: 0,
  cooldownEnd: 0,
  cooldownLine: '',
  mood: 'Lotling is calm',
  week: [
    { d: 'M', v: '', tone: 'none', h: 0, today: false },
    { d: 'T', v: '', tone: 'none', h: 0, today: false },
    { d: 'W', v: '', tone: 'none', h: 0, today: false },
    { d: 'T', v: '', tone: 'none', h: 0, today: false },
    { d: 'F', v: '', tone: 'none', h: 0, today: false },
  ],
  weekNet: '$0.00',
  weekTone: 'flat',
  nudge: '',
  insight: '',
  hidden: false,
};
