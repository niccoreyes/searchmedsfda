import { Section } from '../../ui/Card';
import { FormField } from './FormField';

export function NotesSection() {
  return (
    <Section bare title="Notes">
      <FormField name="notes" label="Additional notes" hideLabel multiline placeholder="Advice, follow-up date" autoComplete="off" />
    </Section>
  );
}
