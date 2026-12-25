import type { PhotoReader } from './usePhoto.types';

const reader: PhotoReader = {
  choose: () =>
    new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = () => resolve(input.files?.[0] && URL.createObjectURL(input.files[0]));
      input.oncancel = () => resolve(undefined);
      input.click();
    }),
  async findInk(source) {
    const { findInk } = await import('./photo');
    try {
      return (await findInk(source))?.url ?? null;
    } finally {
      URL.revokeObjectURL(source);
    }
  },
  host: null,
};

export const usePhoto = () => reader;
