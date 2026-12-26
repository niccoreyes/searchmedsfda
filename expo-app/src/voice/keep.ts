import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'voice-names.txt');

export const readKept = (): string | undefined => (file().exists ? file().textSync() : undefined);
export const writeKept = (text: string) => file().writeSync(text);
