import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { todayKey, type DateKey } from '@/lib/dates';
import { useTrades } from '@/lib/store';
import { Font, Size, Space } from '@/lib/theme';

import { Field, Input, Notice } from './form';
import { Button, Txt } from './ui';

/**
 * A plan written before the open and a review written after the close, one
 * pair per day. Render with key={day} so switching days starts fresh.
 */
export function JournalEditor({ day }: { day: DateKey }) {
  const saved = useTrades((s) => s.journal[day]);
  const saveJournal = useTrades((s) => s.saveJournal);
  const [plan, setPlan] = useState(saved?.plan ?? '');
  const [review, setReview] = useState(saved?.review ?? '');
  const [notice, setNotice] = useState<string | null>(null);

  const changed = plan.trim() !== (saved?.plan ?? '') || review.trim() !== (saved?.review ?? '');
  const isFuture = day > todayKey();

  const save = () => {
    saveJournal({ day, plan, review });
    setNotice(plan.trim() || review.trim() ? 'Notes saved.' : 'Notes cleared.');
  };

  const edit = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setNotice(null);
  };

  return (
    <View style={styles.wrap}>
      <Txt variant="h3">Journal</Txt>
      <Field label="Plan" hint="Before the open">
        <Input
          value={plan}
          onChangeText={edit(setPlan)}
          accessibilityLabel="Plan for the day"
          placeholder="Levels and setups you’re watching, and when you’ll stop for the day"
          multiline
          maxLength={5000}
          style={styles.note}
        />
      </Field>
      {!isFuture && (
        <Field label="Review" hint="After the close">
          <Input
            value={review}
            onChangeText={edit(setReview)}
            accessibilityLabel="Review of the day"
            placeholder="What worked, what didn’t, and one thing to do differently tomorrow"
            multiline
            maxLength={5000}
            style={styles.note}
          />
        </Field>
      )}
      <Notice tone="info" message={notice} />
      <Button label="Save notes" kind="secondary" onPress={save} disabled={!changed} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Space.md,
  },
  note: {
    minHeight: 96,
    paddingTop: Space.md,
    textAlignVertical: 'top',
    fontFamily: Font.body,
    fontSize: Size.body,
  },
});
