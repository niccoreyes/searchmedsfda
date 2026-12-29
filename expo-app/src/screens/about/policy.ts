/** The privacy policy. The same text is a page of the website (scripts/build-pages.mts) and a sheet in About. Change its date with it. */
export const SITE = 'https://rxbuilder.vercel.app';
export const CONTACT = { name: '3D Shed PH', email: 'niccoreyes@gmail.com' };
export const EFFECTIVE = '29 December 2026';
export const SOURCE = 'https://github.com/niccoreyes/searchmedsfda';

/** A paragraph, or what goes out: when, what, and to whom. */
export type Part = string | { when: string; what: string; to: string };

export const POLICY: [title: string | undefined, parts: Part[]][] = [
  [undefined, [
    'Rx Builder is a writing tool for licensed health professionals. This policy is for the iPhone and Android apps and for the website. Where the website differs, it is said under “The website”.',
    'We do not have a server that receives patients, prescriptions or lab requests, and you do not need an account.',
  ]],
  ['What stays on your phone', [
    'Your details as prescriber, your signature, the form you have not finished and the patients you save stay on your phone, encrypted. They are kept out of iCloud and Google backups of the phone. Saved patients open with your face, your fingerprint or a passphrase. We cannot open them or restore them for you.',
    'If you use your face or fingerprint without a passphrase, a face or fingerprint that is added to the phone later can also open them. Add a passphrase to prevent that.',
    'Settings, such as the instructions you write for a lab test, are kept on the phone without this extra encryption and can be part of the phone’s own backup. Do not write patient details in them.',
    'To remind you only now and then that you can support Rx Builder, the app counts on the phone how many prescriptions and lab requests you finished, and on how many days. The count is not sent anywhere. Turn these reminders off at any time in About. If you also ask for a notification, the phone itself shows it, about once a month. It never says anything about patients or medicines.',
    'The app asks for the microphone and speech recognition only when you add medicines by voice. When you choose a photo of your signature, it gets only the photo you pick.',
    'Some US states want apps to ask for the age range of the person using them. Only where such a law applies, the phone app asks the App Store or Google Play whether you are 18 or older. It gets a range, never a birth date, uses it once and keeps and sends nothing of it. If you choose not to say, it keeps the day, so that it does not ask again for a month.',
  ]],
  ['What leaves your phone, and when', [
    { when: 'The app opens with a connection', what: 'A question whether there is a newer medicine list. Nothing about you or a patient', to: 'The website of Rx Builder, which Vercel hosts' },
    { when: 'The app or website opens with a connection, at most once an hour', what: 'A request for one small public file: whether the developer is raising money now, and how far that is. Nothing about you or a patient', to: 'The website of Rx Builder, which Vercel hosts' },
    { when: 'You tap Support on Ko-fi', what: 'Your browser opens the page of the fundraiser. The app sends nothing along and does not learn whether you give', to: 'Ko-fi, whose own policy applies' },
    { when: 'You add medicines by voice and allow the online check', what: 'The names of medicines, as the app’s own list writes them. Words the app does not recognise are not sent', to: 'FHIRLab’s public server or, when that is down, the public server of CSIRO, the national science agency of Australia' },
    { when: 'You connect to a hospital’s record system', what: 'You sign in on that system’s own page. The app then receives the name, birth date, sex and address of the patient you choose', to: 'That hospital’s system, whose own policy applies' },
    { when: 'You tap Send to that system', what: 'A check whether the record already has these orders, then what the app showed you: the orders, and any notes and follow-up day', to: 'That hospital’s system' },
    { when: 'You use the demo record', what: 'A made-up patient and the orders you choose to send. Anyone can read them. The sign-in pages of that server use Google Analytics', to: 'The public test server of SMART Health IT' },
    { when: 'You print, share, back up or export', what: 'The page or file', to: 'Where you choose to put it' },
    'As with any connection, those servers see the internet address of your phone. The address of a hospital system you connected to is remembered on the phone. The access to it is not kept.',
    'All but the website of Rx Builder are run by others. We do not know how long FHIRLab and CSIRO keep the requests they get. What you send to the demo server cannot be taken back or deleted from the app.',
    'A backup is encrypted with a passphrase that only you know. An export for another system is not encrypted, and the app says so first. If you put either in an online folder such as iCloud Drive or Google Drive, that company stores it under its own terms.',
  ]],
  ['Voice', [
    'Your phone turns speech into text by itself. The sound is not sent to us or to anyone else.',
    'The online check of names is your choice. Turn it off at any time under Add by voice, “Check names online”. Names are then looked up only inside the app.',
    'The phone apps offer this check only in countries that are members of SNOMED International. They go by the region and the time zone set on your phone, do not ask for your location, and send neither. In other countries, or when the app cannot tell, nothing is sent for this check.',
  ]],
  ['What we do not do', [
    'The phone apps have no advertising, no tracking and no visit counting. We do not sell or share information about you or your patients.',
  ]],
  ['The website', [
    'To remind you only now and then that you can support Rx Builder, the website counts in your browser how many prescriptions and lab requests you finished, and on how many days. The count is not sent anywhere. Turn these reminders off at any time in About.',
    'Saved patients are encrypted in your browser. Your details as prescriber and your signature are kept there without encryption. So is a form you have not finished, until the app locks and its patient goes into the encrypted part. Clearing the browser’s data deletes everything saved there.',
    'Adding by voice uses the speech service of your browser, which gets the sound: Google in Chrome, Apple in Safari, Microsoft in Edge. The online check of names is offered in every country, and is your choice.',
    'Visits to the app in a browser and the speed of its pages are counted by Vercel, which hosts the website. Vercel is told the site you came from, your country, region and city, the kind of device and browser, how fast the page is, and the name of the button or box that was measured. It uses no cookies for this and gets nothing you type. Opening the app from a record system is not counted.',
  ]],
  ['Deleting', [
    'You can delete one patient or all of them in the app, or all saved patients by deleting the app. Apart from messages you send us, we hold nothing about you or your patients that you could ask us to delete. A backup or page you saved elsewhere stays until you delete it there.',
  ]],
  ['When you write to us', [
    'We get your address and what you write, through Gmail, a service of Google, and use them only to answer you. Ask us to delete your message at any time. Please leave out patient details.',
  ]],
  ['Your duties', [
    'If you keep patient records, laws such as the Philippine Data Privacy Act of 2012 apply to you. Rx Builder gives you tools, such as the lock and the encrypted backup, but it is not a substitute for your own duties.',
  ]],
  ['Children', ['The app is for health professionals, not for children.']],
  ['Changes', ['We will change this page and its date before the app begins to handle information in another way.']],
];
