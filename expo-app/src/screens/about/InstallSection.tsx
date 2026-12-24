import { useInstall } from '../../install';
import { Section } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';

export function InstallSection() {
  const install = useInstall();
  if (!install) return null;
  return (
    <Section title="Install on this device">
      <Text>Opens from the home screen like any app, with or without a connection.</Text>
      {'prompt' in install ? (
        <Button title="Install app" icon="load" onPress={install.prompt} />
      ) : (
        install.steps.map((step, i) => <Text key={step}>{install.steps.length > 1 ? `${i + 1}. ${step}` : step}</Text>)
      )}
    </Section>
  );
}
