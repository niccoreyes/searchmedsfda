import { FormField } from './Field';

export const DateField = ({ label }: { label: string }) => (
  <FormField name="date" label={label} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} />
);
