export interface PickedBackup {
  size: number;
  read: () => Promise<Uint8Array<ArrayBuffer>>;
}

/** Where it goes is up to the browser, which does not say whether it arrived. */
export async function saveFile(name: string, content: Uint8Array<ArrayBuffer>, type: string): Promise<boolean> {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}
export const SAVED = 'in Downloads';

export function pickBackup(): Promise<PickedBackup | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    // No `accept`: phones grey out files whose ending they do not know.
    input.hidden = true;
    const done = () => {
      const file = input.files?.[0];
      input.remove();
      resolve(file && { size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()) });
    };
    input.addEventListener('change', done);
    input.addEventListener('cancel', done);
    // Kept in the dialog that asked, so the browser lets it open the picker.
    (document.querySelector('dialog[open]') ?? document.body).append(input);
    input.click();
  });
}
