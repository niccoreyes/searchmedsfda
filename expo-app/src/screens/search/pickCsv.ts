import { File } from 'expo-file-system';

export interface PickedFile {
  name: string;
  read: () => Promise<string>;
}

/** The system's file picker. Undefined when nothing was chosen. */
export async function pickCsv(): Promise<PickedFile | undefined> {
  const picked = await File.pickFileAsync({
    mimeTypes: ['text/csv', 'text/comma-separated-values', 'application/csv', 'application/vnd.ms-excel', 'text/plain'],
  });
  if (picked.canceled) return undefined;
  const file = picked.result;
  return { name: file.name, read: () => file.text() };
}
