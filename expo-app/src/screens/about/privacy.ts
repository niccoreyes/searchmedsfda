import { Platform } from 'react-native';

/** Follows what is said about the check of spoken names. */
export const CHECKED_WHERE = ', in countries that are members of SNOMED International';

/** What the phone app keeps and sends, for the Privacy section. */
export const PRIVACY = [
  'When you add medicines by voice, your phone turns speech into text by itself and the sound does not leave it. If you allow it, the names of the medicines, as the FDA list writes them, are checked on the server of FHIRLab or, when that is down, of CSIRO, the national science agency of Australia. Words that are not in the list are not sent. The check is only there in countries that are members of SNOMED International, by the region and time zone set on this phone. Elsewhere, or when that is not known, nothing is sent for it.',
  `Saved patients, the form you have not finished and your signature are encrypted, and stay on this phone: they are not in ${Platform.OS === 'ios' ? 'iCloud' : 'your Google account'} or in a backup of the phone. Your fingerprint, your face or a passphrase opens saved patients, and there is no other way in. Deleting the app deletes them.`,
  'You can make a backup under Saved: one encrypted file, kept where you choose, that only its passphrase opens. The app itself sends it nowhere. If you choose a folder of an online service, that service gets the encrypted file. An export for another system is not encrypted.',
  'The app counts no visits and holds no advertising. When it opens with a connection, it reads, at most once an hour, one small public file from the website of Rx Builder that says whether the developer is raising money. To remind you only now and then, it counts on this phone how many prescriptions you finished. That count is not sent anywhere.',
];
