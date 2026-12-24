import { ScrollView } from 'react-native';

import { useDrugList } from '../../drugs/list';
import { store } from '../../store/store';
import { Section } from '../../ui/Card';
import { Heading, Text } from '../../ui/Text';
import { screenContent } from '../../ui/tokens';

export function AboutScreen() {
  const { info } = useDrugList();
  return (
    <ScrollView contentContainerStyle={screenContent}>
      <Heading>About Rx Builder</Heading>
      <Text tone="inkMuted">Search the drugs registered with the Philippine FDA and write a prescription, with or without a connection.</Text>
      <Section title="Drug list">
        <Text>
          {!info
            ? 'Loading…'
            : info.source === 'file'
              ? `${info.count.toLocaleString()} drugs from your file ${info.name}.`
              : `${info.count.toLocaleString()} drugs, version ${info.version}, from the FDA Philippines drug products database.`}
        </Text>
      </Section>
      <Section title="Privacy">
        <Text>Patients and prescriptions stay on this device and are never sent to a server.</Text>
        <Text>
          {store.protection === 'encrypted' ? 'They are encrypted.' : 'They are not encrypted: anyone who can use this browser can read them.'}
        </Text>
      </Section>
    </ScrollView>
  );
}
