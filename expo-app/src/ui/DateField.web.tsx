import { unstable_createElement, View } from 'react-native';

import { form, useForm } from '../form';
import { inputStyle } from './Field';
import { Label } from './Label';

/** The browser's own date picker. */
export function DateField({ label }: { label: string }) {
  const value = useForm((rx) => rx.date);
  return (
    <View>
      <Label htmlFor="date">{label}</Label>
      {unstable_createElement('input', {
        id: 'date',
        type: 'date',
        value,
        onChange: (event: { target: HTMLInputElement }) => form.update({ date: event.target.value }),
        style: [inputStyle.input, { fontFamily: 'system-ui, sans-serif', boxSizing: 'border-box', width: '100%' }],
      })}
    </View>
  );
}
