import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { form, refreshDate, useForm } from '../../form';
import { suited } from '../../labs/suited';
import type { PageKind } from '../../prescription';
import { Preview } from '../../rx-page/Preview';
import { useLockedAway } from '../../store/keeping';
import { BackHeader } from '../../ui/BackHeader';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { Segmented } from '../../ui/Segmented';
import { screenContent, themed } from '../../ui/tokens';
import { askToUnlock } from '../unlock/unlock';
import { PageActions } from './PageActions';

export function PageScreen({ kind, onBack, onKind }: { kind: PageKind; onBack: () => void; onKind: (kind: PageKind) => void }) {
  const styles = useStyles();
  const current = useForm((rx) => rx);
  const rx = useMemo(() => ({ ...current, kind }), [current, kind]);
  const [problem, setProblem] = useState<string>();
  const onProblem = useCallback((reason?: string) => setProblem(reason), []);
  const locked = useLockedAway();
  useEffect(refreshDate, []);
  const unlock = () => void askToUnlock('open').catch((error: Error) => setProblem(error.message));
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={screenContent}>
        <BackHeader title={kind === 'rx' ? 'Prescription page' : 'Lab request page'} back="the form" onBack={onBack} />
        {current.items.length > 0 && current.tests.length > 0 && (
          <Segmented
            id="paper"
            label="Page"
            hideLabel
            options={[
              { value: 'rx', title: 'Prescription' },
              { value: 'labs', title: 'Lab request' },
            ]}
            value={kind}
            onChange={onKind}
          />
        )}
        {kind === 'labs' && !locked && current.tests.some((test) => suited(test.preparation, current).trim()) && (
          <View style={{ flexDirection: 'row' }}>
            <Chip
              title="Print the instructions"
              label="Print the instructions for the patient under the tests"
              icons={['page', 'check']}
              selected={current.printPreparation}
              onChange={(printPreparation) => form.update({ printPreparation })}
            />
          </View>
        )}
        {problem && <Banner tone="danger" text={problem} />}
        {locked === 'nothing' ? (
          <EmptyState icon="page" title="Nothing on this form" text="It was cleared when the app locked. What you saved is under Saved." action={<Button title="Back to the form" kind="primary" onPress={onBack} />} />
        ) : locked ? (
          <EmptyState
            icon="lock-closed"
            title={kind === 'rx' ? 'The prescription is locked away' : 'The lab request is locked away'}
            text="Unlock to see it here again."
            action={<Button title="Unlock" kind="primary" onPress={unlock} />}
          />
        ) : (
          <View style={styles.sheet}>
            <Preview rx={rx} onProblem={onProblem} />
          </View>
        )}
      </ScrollView>
      <PageActions kind={kind} onForm={onBack} locked={locked !== undefined} />
    </View>
  );
}

const useStyles = themed((c) => ({
  sheet: { borderWidth: 1, borderColor: c.line, backgroundColor: '#ffffff' },
}));
