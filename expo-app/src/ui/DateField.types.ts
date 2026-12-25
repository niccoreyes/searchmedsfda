import type { FieldShellProps } from './FieldShell';

export interface DateFieldProps extends FieldShellProps {
  /** YYYY-MM-DD */
  value: string;
  onChange: (date: string) => void;
}
