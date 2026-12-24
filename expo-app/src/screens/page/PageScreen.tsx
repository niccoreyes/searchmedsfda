import { ScrollView, View } from 'react-native';

import { useForm } from '../../form';
import { Preview } from '../../rx-page/Preview';
import { BackHeader } from '../../ui/BackHeader';
import { screenContent, themed } from '../../ui/tokens';
import { PageActions } from './PageActions';

export function PageScreen({ onBack }: { onBack: () => void }) {
  const styles = useStyles();
  const rx = useForm((current) => current);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={screenContent}>
        <BackHeader title="Prescription page" back="the form" onBack={onBack} />
        <View style={styles.sheet}>
          <Preview rx={rx} />
        </View>
      </ScrollView>
      <PageActions />
    </View>
  );
}

const useStyles = themed((c) => ({
  sheet: { borderWidth: 1, borderColor: c.line, backgroundColor: '#ffffff' },
}));
