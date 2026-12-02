import type { Widget } from 'expo-widgets';

import type { TodayWidgetProps } from './today-props';

/**
 * Home-screen widgets exist on iOS and Android only (today-widget.ios.tsx and
 * today-widget.android.tsx). Everywhere else there's nothing to update.
 */
const widget: Widget<TodayWidgetProps> | null = null;
export default widget;
