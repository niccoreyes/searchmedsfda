import { Section } from '../../ui/Card';
import { FormField } from './FormField';

export function NotesSection() {
  return (
    <Section title="Notes">
      <FormField name="notes" label="Additional notes" multiline autoComplete="off" />
    </Section>
  );
}
