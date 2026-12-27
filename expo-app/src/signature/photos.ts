import { Directory, Paths } from 'expo-file-system';

/** The picker leaves a copy of each photo it gives. A signature must not stay there as a plain picture. */
export function clearPhotos() {
  try {
    const copies = new Directory(Paths.cache, 'ImagePicker');
    if (copies.exists) copies.delete();
  } catch {
    // Then when the app locks or starts.
  }
}
