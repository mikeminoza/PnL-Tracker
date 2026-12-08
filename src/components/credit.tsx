import Constants from 'expo-constants';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { Space } from '@/lib/theme';

export const AUTHOR = 'Mike Arthur Miñoza';

/**
 * Who made the app, and with `version` which version this is: one faint line. It always sits at
 * the very bottom: its `marginTop: 'auto'` takes up any spare height, so inside a scroll view whose
 * content has `flexGrow: 1` it rests on the bottom edge of a short screen and follows a long one.
 */
export function Credit({ version = false }: { version?: boolean }) {
  const number = version ? Constants.expoConfig?.version : undefined;
  const line = `${number ? `Lotling ${number} · ` : ''}Made by ${AUTHOR}`;
  return (
    <View style={styles.credit}>
      <Txt variant="tiny" style={styles.text}>
        {line}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  credit: {
    marginTop: 'auto',
    paddingTop: Space.xl,
    paddingHorizontal: Space.gutter,
    alignItems: 'center',
  },
  text: {
    opacity: 0.6,
    textAlign: 'center',
  },
});
