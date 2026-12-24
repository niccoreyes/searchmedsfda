export interface Question {
  title: string;
  message?: string;
  /** Says what happens, such as "Delete patient". Never just "OK". */
  confirm: string;
}
