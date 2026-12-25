import type { PickedFile } from './pickCsv';

export function pickCsv(): Promise<PickedFile | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.hidden = true;
    const done = () => {
      const file = input.files?.[0];
      input.remove();
      resolve(file && { name: file.name, read: () => file.text() });
    };
    input.addEventListener('change', done);
    input.addEventListener('cancel', done);
    // Kept in the dialog that asked, so the browser lets it open the picker.
    (document.querySelector('dialog[open]') ?? document.body).append(input);
    input.click();
  });
}
