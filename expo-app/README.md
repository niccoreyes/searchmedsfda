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

## Headers, updates and framing

- The Content-Security-Policy allows the app's own files and `https://tx.fhirlab.net` only. `npm run serve`
  sends the same headers, so the browser tests run under it.
- `frame-ancestors 'self'`: no other site may show the app in a frame, because a hidden frame could lead
  someone to press buttons over saved patients. A health record system that launches the app inside its own
  page needs its address added there.
- `sw.js` replaces the earlier app's worker at once. A later version of this app waits until the reader
  presses Reload. Going back to the earlier app needs its `sw.js` at the same address.
- `public/index.html` gives no `og:url`, so both live addresses preview as themselves. The preview picture
  is taken from `rxbuilder.vercel.app`, because previews need a complete address.

## Where things are

- `src/App.tsx`, `src/shell` – the header, tabs and which screens show at which width.
- `src/screens` – one folder per screen, one file per part of it.
- `src/ui` – colours, sizes and components. `DESIGN.md` says when to use which.
- `src/prescription.ts`, `src/form.ts`, `src/rxDate.ts` – what a prescription holds, the one being written, and which date it gets.
- `src/signature` – drawing and showing a signature.
- `src/legacy` – reads the draft of today's app without changing it.
- `src/drugs` – the drug list: packing, search, and the check for a newer list. In browsers it runs in `worker.ts`.
- `src/fhir` – prescription to FHIR R4 `Patient` and `MedicationRequest`, and back. The prescriber and clinic are contained in the request.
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
