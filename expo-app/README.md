# Rx Builder, Expo version

A trial of the Rx Builder on Expo (React Native) for the web, Android and iOS. It covers part of
the current app; `PARITY.md` lists what it does and does not do.

Needs Node 24 or newer. Run everything from this folder.

| To | Run |
| --- | --- |
| Install | `npm ci` |
| Build the website into `dist/` | `npm run build:web` |
| Serve that build at http://localhost:4220 | `npm run serve` |
| Check types, run unit tests | `npm run typecheck`, `npm test` |
| Test the build in Chromium and WebKit | `npx playwright install chromium webkit`, then `npm run test:e2e` |
| Run on Android or iOS | `npm run android`, `npm run ios` |

`dist/` works on any static host at the root of an address. `vercel.json` holds the headers it
should be sent with. On Vercel, set the project's root directory to `expo-app` and allow files
outside it, because the build reads `../Combined_All_CPR.csv`.

## Where things are

- `src/drugs` – the drug list: packing, search, and the check for a newer list. In browsers it runs in `worker.ts`.
- `src/fhir` – prescription to FHIR R4 `Patient` and `MedicationRequest`, and back.
- `src/store` – the only code that saves patients. Replace one file to change how.
- `src/rx-page` – the printed page. Replace `render.ts` to change its look.
- Files ending in `.web.ts` are used in browsers; the file without it is used on phones.

When `Combined_All_CPR.csv` changes, the build stops until `src/drugs/shipped.json` has the new
version and file hash.

## What is encrypted

- Android and iOS: saved patients, prescriptions and the unfinished form, with SQLCipher. The key is
  random and kept in the Keystore or Keychain. If the build lacks SQLCipher the app refuses to save.
- Web: nothing. Patients and prescriptions are in IndexedDB and the unfinished form is in
  localStorage. The Saved screen says so.
- The drug list is public and not encrypted anywhere.
