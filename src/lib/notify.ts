import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * Local notifications for the daily goal and loss limit. They fire on the
 * phone the moment a saved trade crosses a line, so no push server is needed.
 * The web has no system notifications here; the Overview card shows the same
 * state in the app.
 */
const CHANNEL = 'daily-limits';
let configured = false;

export function configureNotifications() {
  if (Platform.OS === 'web' || configured) return;
  configured = true;
  // Show the banner even while the app is open, which is when trades get logged.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Daily goal and loss limit',
      importance: AndroidImportance.HIGH,
    }).catch(() => {});
  }
}

/** Asks once; returns whether notifications are allowed. */
export async function askNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

const OFFERED_KEY = 'pnl-tracker/notifications-offered';

/**
 * Asks for notifications the first time a trade is logged on this phone, once. Goal and limit alerts
 * otherwise only ask when the limits are saved here, so a second phone (which gets the limits by
 * sync) and anyone without limits (the losing-streak alert needs none) would never get one.
 */
export async function offerNotifications() {
  if (Platform.OS === 'web') return;
  try {
    if (await AsyncStorage.getItem(OFFERED_KEY)) return;
    await AsyncStorage.setItem(OFFERED_KEY, '1');
    await askNotificationPermission();
  } catch {
    // Not worth interrupting the trade being saved.
  }
}

export async function notifyNow(title: string, body: string) {
  if (Platform.OS === 'web') return;
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    });
  } catch {
    // A missed notification isn't worth interrupting the trade being saved.
  }
}
