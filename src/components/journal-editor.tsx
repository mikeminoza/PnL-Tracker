import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { todayKey, type DateKey } from '@/lib/dates';
import { useTrades } from '@/lib/store';
import { Font, Size, Space } from '@/lib/theme';

import { Field, Input, Notice } from './form';
import { Button, Txt } from './ui';

/**
 * A plan written before the open and a review written after the close, one pair per day. Render with
 * key={day}: picking another day remounts it, and saves what was typed on the day being left.
 */
export function JournalEditor({ day }: { day: DateKey }) {
  const saved = useTrades((s) => s.journal[day]);
  // What's been typed in each field, or null to show the saved text, which a sync can bring from
  // another device while this is open. Saving sends only what was typed, so a review written on the
  // laptop isn't wiped by a plan edited on the phone.
  const [planDraft, setPlanDraft] = useState<string | null>(null);
  const [reviewDraft, setReviewDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const plan = planDraft ?? saved?.plan ?? '';
  const review = reviewDraft ?? saved?.review ?? '';
  const changed = plan.trim() !== (saved?.plan ?? '') || review.trim() !== (saved?.review ?? '');
  const isFuture = day > todayKey();

  // Leaving the day (another day picked, or the screen closed) saves what was typed instead of losing it.
  const drafts = useRef({ planDraft, reviewDraft });
  useEffect(() => {
    drafts.current = { planDraft, reviewDraft };
  });
  useEffect(
    () => () => {
      const left = drafts.current;
      if (left.planDraft !== null || left.reviewDraft !== null) saveDrafts(day, left.planDraft, left.reviewDraft);
    },
    [day],
  );

  const save = () => {
    const kept = saveDrafts(day, planDraft, reviewDraft);
    setPlanDraft(null);
    setReviewDraft(null);
    setNotice(kept ? 'Notes saved.' : 'Notes cleared.');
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
          onChangeText={edit(setPlanDraft)}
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
            onChangeText={edit(setReviewDraft)}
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

/**
 * Saves the typed fields over the day's latest entry; a field left untyped (null) keeps what's saved.
 * Does nothing when that changes nothing. Returns whether the day still has notes.
 */
function saveDrafts(day: DateKey, planDraft: string | null, reviewDraft: string | null): boolean {
  const { journal, saveJournal } = useTrades.getState();
  const latest = journal[day];
  const plan = (planDraft ?? latest?.plan ?? '').trim();
  const review = (reviewDraft ?? latest?.review ?? '').trim();
  if (plan !== (latest?.plan ?? '') || review !== (latest?.review ?? '')) saveJournal({ day, plan, review });
  return !!(plan || review);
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
