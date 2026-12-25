import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { useForm } from '../../form';
import type { PageKind } from '../../prescription';
import { Preview } from '../../rx-page/Preview';
import { BackHeader } from '../../ui/BackHeader';
import { Banner } from '../../ui/Banner';
import { Segmented } from '../../ui/Segmented';
import { screenContent, themed } from '../../ui/tokens';
import { PageActions } from './PageActions';

export function PageScreen({ kind, onBack, onKind }: { kind: PageKind; onBack: () => void; onKind: (kind: PageKind) => void }) {
  const styles = useStyles();
  const current = useForm((rx) => rx);
  const rx = useMemo(() => ({ ...current, kind }), [current, kind]);
  const [problem, setProblem] = useState<string>();
  const onProblem = useCallback((reason?: string) => setProblem(reason), []);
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
        {problem && <Banner tone="danger" text={problem} />}
        <View style={styles.sheet}>
          <Preview rx={rx} onProblem={onProblem} />
        </View>
      </ScrollView>
      <PageActions kind={kind} onForm={onBack} />
    </View>
  );
}

const useStyles = themed((c) => ({
  sheet: { borderWidth: 1, borderColor: c.line, backgroundColor: '#ffffff' },
}));
