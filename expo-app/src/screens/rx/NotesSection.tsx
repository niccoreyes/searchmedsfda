import { Section } from '../../ui/Card';
import { FollowUp } from './FollowUp';
import { FormField } from './FormField';

/** Printed under the medicines or the tests. Each page has its own. */
export function NotesSection({ name, placeholder }: { name: 'notes' | 'testNotes'; placeholder: string }) {
  return (
    <Section bare title="Notes">
      <FormField name={name} label="Additional notes" hideLabel multiline placeholder={placeholder} autoComplete="off" />
      <FollowUp />
    </Section>
  );
}
