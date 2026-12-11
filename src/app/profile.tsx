import { router, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Field, Input, Notice, confirmAction } from '@/components/form';
import { ProfilePicture, useProfile } from '@/components/profile-picture';
import { ScreenHeader, useSheetTop } from '@/components/screen-header';
import { Button, Txt } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { NAME_MAX, choosePhoto, cleanProfileName, removePhoto, saveProfileName } from '@/lib/profile';
import { Space, usePalette } from '@/lib/theme';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/account');
}

/** Edit profile: a photo (or the avatar while there's none) and the name they go by. */
export default function ProfileScreen() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const sheetTop = useSheetTop();
  const focused = useIsFocused();
  const { user, ownName, fallback, email, photo } = useProfile();
  const [name, setName] = useState(ownName ?? '');
  const [busy, setBusy] = useState<'photo' | 'remove' | 'name' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const nameChanged = cleanProfileName(name) !== (ownName ?? '');

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<string | null>, failure: string) => {
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      setNotice(await action());
    } catch (e) {
      setError(`${failure} ${friendlyError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const pickPhoto = () => {
    if (!user) return;
    void run('photo', async () => ((await choosePhoto(user)) ? 'Photo saved.' : null), 'Couldn’t save the photo.');
  };

  const askRemovePhoto = () => {
    if (!user) return;
    confirmAction({
      title: 'Remove your photo?',
      message: 'Your avatar shows in its place.',
      confirmLabel: 'Remove photo',
      busyLabel: 'Removing…',
      onConfirm: () => run('remove', async () => (await removePhoto(user), 'Photo removed.'), 'Couldn’t remove the photo.'),
    });
  };

  const saveName = () => {
    if (!user || !nameChanged) return;
    void run(
      'name',
      async () => {
        await saveProfileName(user, name);
        setName(cleanProfileName(name));
        return 'Name saved.';
      },
      'Couldn’t save your name.',
    );
  };

  return (
    <ScrollView
      style={{ backgroundColor: p.paper }}
      keyboardShouldPersistTaps="handled"
      // On iOS the content makes room for the keyboard, so the field being typed in stays in view.
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.content, { paddingTop: sheetTop, paddingBottom: insets.bottom + Space.xxl }]}>
      <ScreenHeader title="Edit profile" onClose={close} />

      <View style={styles.photo}>
        <ProfilePicture size={120} animate={focused} />
        <Txt variant="small" color={p.muted} style={styles.center}>
          {photo ? 'Your profile photo, on every device you sign in on.' : 'Your avatar shows here until you add a photo.'}
        </Txt>
        <View style={styles.buttons}>
          <Button
            label={busy === 'photo' ? 'Saving photo…' : photo ? 'Change photo' : 'Add a photo'}
            onPress={pickPhoto}
            disabled={busy !== null}
            style={styles.flex}
          />
          {photo ? (
            <Button
              label={busy === 'remove' ? 'Removing…' : 'Remove'}
              kind="secondary"
              onPress={askRemovePhoto}
              disabled={busy !== null}
              style={styles.flex}
            />
          ) : null}
        </View>
      </View>

      <Field label="Name" hint={`Leave it empty to use “${fallback}”.`}>
        <Input
          value={name}
          onChangeText={(v) => {
            setName(v);
            setNotice(null);
          }}
          onSubmitEditing={saveName}
          placeholder={fallback}
          maxLength={NAME_MAX}
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="name"
          textContentType="name"
          returnKeyType="done"
          accessibilityLabel="Name"
        />
      </Field>
      <Button label={busy === 'name' ? 'Saving…' : 'Save name'} kind="secondary" onPress={saveName} disabled={!nameChanged || busy !== null} />

      <Notice message={error} />
      <Notice message={notice} tone="info" />

      {email ? (
        <Txt variant="small" color={p.muted}>
          Signed in as {email}.
        </Txt>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: Space.gutter,
    gap: Space.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  photo: {
    alignItems: 'center',
    gap: Space.md,
  },
  center: {
    textAlign: 'center',
  },
  buttons: {
    flexDirection: 'row',
    gap: Space.md,
    alignSelf: 'stretch',
  },
  flex: {
    flex: 1,
  },
});
