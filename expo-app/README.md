# Rx Builder, Expo version

Rx Builder on Expo (React Native) for the web, Android and iOS. This is what the live site serves.
`PARITY.md` compares it with the earlier app at the root of this repository.

Needs Node 24 or newer. Run everything from this folder.

| To | Run |
| --- | --- |
| Install | `npm ci` |
| Build the website into `dist/` | `npm run build:web` |
| Serve that build at http://localhost:4220 | `npm run serve` |
| Check types, run unit tests | `npm run typecheck`, `npm test` |
| Test the build in Chromium and WebKit | `npx playwright install chromium webkit`, then `npm run test:e2e` |
| Run on Android or iOS | `npm run android`, `npm run ios` |

`dist/` works on any static host at the root of an address. `../vercel.json` builds this
folder on Vercel and holds the headers it should be sent with. The build reads `../Combined_All_CPR.csv`.

To go back to the earlier app, remove `../vercel.json`: Vercel then serves the root of the repository again.

## Headers, updates and framing

- The newest drug list is a file of the website: `npm run data` writes it to `public/drugs/`, and the app reads it from there. No other server has it.
- The Content-Security-Policy allows the app's own files and, to check spoken names against SNOMED CT, the terminology servers `https://tx.fhirlab.net` and `https://tx.ontoserver.csiro.au` only. `npm run serve`
  sends the same headers, so the browser tests run under it. `/ehr.html` is the one exception, see below.
- `frame-ancestors 'self'`: no other site may show the app in a frame, because a hidden frame could lead
  someone to press buttons over saved patients. A health record system that launches the app inside its own
  page needs its address added there.
- `sw.js` replaces the earlier app's worker at once. A later version of this app waits until the reader
  presses Reload. Going back to the earlier app needs its `sw.js` at the same address.
- `public/index.html` gives no `og:url`, so both live addresses preview as themselves. The preview picture
  is taken from `rxbuilder.vercel.app`, because previews need a complete address.

## Connecting to a health record

Optional: the entry is in About. It follows [SMART App Launch 2.2](https://hl7.org/fhir/smart-app-launch/),
in browsers in the same window without pop-ups, and on phones in the system's own sign-in browser. Being launched from
inside a record system works in browsers only. On phones the redirect address is `com.niccoreyes.rxbuilder:/ehr`. Whoever runs the record system registers Rx Builder with these details:

| | |
| --- | --- |
| Kind of client | Public, authorization code with PKCE (S256), no secret |
| Client id | `rx-builder`, or any other; the doctor can type it |
| Launch address and redirect address | `https://<this site>/ehr.html`, the same for both |
| Scopes | `launch` (or `launch/patient`), `patient/Patient.r`, `patient/MedicationRequest.cs`, `patient/ServiceRequest.cs`; their `.read` and `.write` forms on servers without version 2 scopes. `patient/DocumentReference.cs` and `patient/DeviceRequest.cs` too, only where `scopes_supported` names them |
| CORS | This site, for the discovery document, the token address and the FHIR address, with the headers `Authorization` and `Content-Type`. To remove orders, also the method `PUT` and the header `If-Match` |
| Encryption | `https` addresses only. The sign-in page and the token address must be on the same host |

- **Launch.** A server that never worked on this device is asked about first, by its host name. Those in `KNOWN`
  in `src/smart/address.ts` are not. If its sign-in page is on another host, that is asked about too, because a false
  server could send the doctor to the real one's sign-in page and collect the access. A record system must
  therefore also check `aud`, as the specification demands.
- **Patient.** Shown first. The form changes only after a tap, and a form for somebody else is never overwritten without it.
  A form that was written for one chart never moves to another, also when the names are the same (`isOfAnotherChart` in
  `src/smart/guard.ts`). Only a form that was typed by hand can be put on a chart.
  A `birthDate` of only a year ("1968") or a month ("1968-03") gives an approximate age: this year minus that year, or the
  months between. The patient's details say "Born 1968, about 58" and the message says so too. An age that was typed for the
  patient stays instead. No month or day is made up, and a birth date is never kept or sent, only the age on the form.
  Without a `birthDate`, the age is read from the extension `https://rxbuilder.vercel.app/fhir/StructureDefinition/stated-age`:
  a `valueAge` in years (UCUM `a`), which the record has counted on to today.
- **Chart requester.** Browser chart launches request `openid fhirUser` when SMART advertises SSO or both scopes.
  Supply `issuer` and a CORS-readable `jwks_uri` on the sign-in origin. Sign with RS256 or ES256, echo the nonce
  and grant read access to the named Practitioner or PractitionerRole and its practitioner. Include the role's
  organization display or allow its Organization read. References must be relative or under the exact FHIR base.
  Missing or rejected identity ends that sign-in. The earlier of token expiries ends the connection.
  Both order types use the signed-in reference. A record that gives the clinician no name always requires
  confirmation. A role without `organization` is a clinician without a fixed clinic: then the clinic is neither shown
  nor compared. Standalone connections and servers without identity use an explicitly confirmed
  local prescriber. Neither path updates a profile when it sends.
  Only what the form says against that clinician asks for a check: another name (whatever the order, titles or initials),
  another PRC number or another clinic. A choice made there is not asked again while the connection and those three stay.
  Where nothing speaks against the clinician, the record fills what is empty on the form, when the patient is put on it,
  on connecting and before sending: the name and PRC number,
  the PTR and S2 numbers (Practitioner identifiers of the systems `https://rxbuilder.vercel.app/fhir/ptr` and `/fhir/s2`),
  the specialty (the `text` of every `specialty` of the role, with its codings kept while the text stays the same) and the
  clinic with its address (the Organization, whose address is optional). The message says so and offers Undo. What was typed
  stays. A clinic that came from the record gives way when another one is chosen there: `fhirUser` may be another role each
  time, and it is never compared with `sub`.
- **Sending.** Explicit Send starts a FHIR batch. Every order carries an identifier that never changes. The record is searched
  for it first and each entry is a conditional create, so trying again does not write it twice. Only a server that
  supports neither could. The drawn signature is not sent. Later changes here do not change what was sent, unless the
  record replaces orders (below) and the clinician sends again.
  An order the record has already is compared with the one here (`src/smart/same.ts`), by what this app writes only. If it says
  something else, or the record answers 409 or 412, it is shown as not sent, with the advice to change it there. "200" to a
  conditional create is looked up again, because it does not say what the order there says.
- **Replacing.** A record whose search answer carries the tag `replaces-orders` of the system
  `https://vitalscribe.vercel.app/fhir`, also with nothing in it, takes a changed medicine or test under the same
  identifier in place of the earlier one, and leaves cancelled ones out of the search. It is searched when the question
  opens. A changed line then says so, and "Replace in …" posts it; a line it no longer has can be sent again. Notes and
  the follow-up day are never replaced, and no other record is sent a changed order.
- **Loading from the chart.** Where the token may search them, "Load current orders" reads the patient's active
  `MedicationRequest` and `ServiceRequest` with `patient` and `status` alone, and follows `next` links that stay on the same
  record (`src/smart/client.ts`). Each kind says for itself when it is not offered by `/metadata`, not permitted or refused.
  Orders this app wrote keep their order number and day; others are listed by day and marked as written elsewhere
  (`src/smart/chart.ts`). A line left as loaded is never sent again, because what comes back on the form need not be word for
  word what was stored. A changed one is sent only where it can replace the earlier order, never as a second one. Removing a
  loaded line cancels nothing in the chart, and the question says so. Unsaved work on the form moves to the forms not saved.
- **Removing an order.** `.ru` is asked for only from a server whose `scopes_supported` covers it, and "Remove" stands beside a
  listed order only where that was granted and `/metadata` lists `update` for the type. After a question that names the order,
  it is `PUT` as read with only the status changed (`cancelled`, or `revoked` for a `ServiceRequest`) and `If-Match`; nothing
  is ever deleted. Taking a line off the form alone changes nothing in the record. `412` reads the order again and asks again;
  no answer or a server error is tried once more, then said to be unknown.
- **The front address.** `/?iss=…&launch=…` is passed on to `/ehr.html`, for a record system that was given only the site.
- **Vaccines, devices, notes and the day to come back.** A record gets these as what they are only if it gives the scope and its
  `/metadata` lists `create` for the resource. Any other gets the form of before: every line as a medicine or a test, with the notes on each.
  - `DocumentReference` turns on all of this: vaccines are `MedicationRequest` with the category `IMMUNIZ` of `v3-ActCode` and a CVX code
    where the name is certain, directions are also written as data where they can be read without doubt or the doctor confirmed the reading, the notes are one
    `DocumentReference` for medicines and one for tests (`text/plain`, the day in `attachment.creation`), and the follow-up day is a
    `ServiceRequest` with the code `FOLLOWUP` of `v2-0276`.
  - `DeviceRequest` alone decides whether devices are sent as that.
  - Notes and follow-up carry the prescription's id under `https://rxbuilder.vercel.app/fhir/prescription/notes`, `/lab-notes` and
    `/follow-up`, so they too are written once. A line the record has in the earlier form counts as there.
- **What is shown before sending.** Where it goes, for whom, and every text in the orders, read from what is sent
  (`src/smart/contents.ts`). It is asked each time.
- **The demo.** About opens the public SMART App Launcher, which anyone can read. A server under `smarthealthit.org` is the
  demo, also when its address was typed. It gets a form of its own (`startDemo` in `src/form.ts`), and the doctor's own form
  waits untouched. `src/smart/guard.ts` is asked right before anything is sent: only a form that was started in the demo, for its
  made-up patient exactly as given, can go there, and it can go nowhere else. Notes, prescriber and signature stay here. Demo
  forms are never kept or saved, saved patients cannot be opened meanwhile, and pages and copied text are marked.
- **What is kept.** The access, clinician and patient are in `sessionStorage` of that tab, and go with Disconnect, Lock, 15 minutes
  without use, or the end of the access. There is no refresh token. `localStorage` holds only the addresses and
  client ids that worked. The one-time code is taken out of the address before anything is drawn. A browser's
  request for `/ehr.html` does carry it to the host of this site, where it is useless without the PKCE key.
- **After the first release with `/ehr.html`,** a browser that still runs the version before opens that one. Its
  Reload message then continues the launch.

### Why `/ehr.html` has its own policy

A browser can only reach addresses in `connect-src`, and nobody can list every hospital's server beforehand. `/ehr.html` is
the same app under a policy that differs in one place, `connect-src 'self' https:`. Every other address stays as strict as
before. As soon as the page knows which server is meant, it adds a second policy that leaves only this app, the terminology server and that
one server (`reachOnly` in `src/smart/connection.web.ts`). Another server needs a fresh page.

What remains: if hostile code ever ran inside `/ehr.html`, the browser would not stop it from sending data to
another server before that second policy is in place. `script-src 'self'` is what keeps such code out, on every page. If all
record systems are known one day, list them in place of `https:`.

A record that tags its search answers `takes-medication` gets each medicine as a FHIR `Medication` inside the order
(`src/fhir/medication.ts`), with no extension of this app, and an optional lab test says so in a note; any other record gets the older shape. Both are read, and saved
prescriptions and backups keep the older one. `tests/fixtures/medication-orders.json` is a made-up example of what is sent.

To check what is sent with the [validator of HL7](https://github.com/hapifhir/org.hl7.fhir.core/releases), run
`FHIR_EXAMPLES=/tmp/examples.json npx jest kindsSent`. It writes two batches and the stored form of a made-up prescription. Give the
validator each batch and resource as a file, `-version 4.0.1`, and as `-ig` a folder with the files of `public/fhir` renamed to `.json`.

## Where things are

- `src/App.tsx`, `src/shell` – the header, tabs and which screens show at which width.
- `src/screens` – one folder per screen, one file per part of it.
- `src/ui` – colours, sizes and components. `DESIGN.md` says when to use which.
- `src/prescription.ts`, `src/form.ts`, `src/rxDate.ts` – what a prescription holds, the one being written, and which date it gets.
- `src/signature` – drawing a signature, or finding it in a photo.
- `src/legacy` – reads the draft of today's app without changing it, and brings it over once.
- `src/age` – the phone apps ask the store for the age range, only where a law wants that. Apple needs the Declared Age Range capability for it.
- `src/drugs` – the drug list: packing, search, and the check for a newer list. In browsers it runs in `worker.ts`.
- `src/sig` – reads shorthand in directions, see `sig-shorthand/README.md`, and works out the quantity. All of it is in the app.
- `src/market` – the PhilHealth YAKAP GAMOT list, and finding an FDA entry on it.
- `src/kinds.ts`, `src/followUp.ts` – whether a line is a medicine, a vaccine or a device, and the day to come back in the notes. Both by
  fixed rules, and the doctor is never asked what a line is. The lists were prepared beforehand, see `item-kinds/README.md`. Every line
  is stored as a `MedicationRequest`, so that an earlier version loses none.
- `src/fhir/dosage.ts` – directions as data. What every word is understood of is data by itself. With other words around it, the app shows
  one chip, "Do you mean: 1 tablet, twice a day?", and only a tap makes it data. The words always stay as the doctor wrote them.
- `src/fhir` – prescription to FHIR R4 `Patient` and `MedicationRequest`, and back. The prescriber and clinic are contained in the request.
- `src/smart`, `src/screens/record` – signing in to a health record, reading its patient and sending orders.
- `src/store` – the only code that saves patients. For browsers: `keys.web.ts` encrypts, `database.web.ts` stores,
  `vault.web.ts` locks and unlocks, `keeping.web.ts` looks after the unfinished form.
  The same files without `.web` do it on phones, with `modules/local-only` for the Keychain or Keystore, Face ID and fingerprint.
- `src/screens/unlock` – asks for the face, fingerprint, passkey or passphrase.
- `src/backup`, `src/screens/backup` – backup, restore and export, see below.
- `src/rx-page` – the prescription page. `page.ts` and `layout.ts` decide its look for the preview, print, PDF and
  picture on every platform. After changing this folder, run `npm run data` so the phone apps get the change.
- Files ending in `.web.ts` are used in browsers; the file without it is used on phones.

The lab tests, packages and LOINC codes are tables in `labs/`, explained in `labs/README.md`. The PhilHealth YAKAP GAMOT list is `data/yakap.tsv`, and the FDA entries matched with it by meaning are `data/yakap-meaning.tsv`, both explained in `data/README.md`. The medicine prices are `data/prices.tsv` and `data/mrp.tsv`, explained in `data/PRICES.md`; `src/market` matches them to the drug list.

When `Combined_All_CPR.csv` changes, the build stops until `src/drugs/shipped.json` has the new
version and file hash.

## One record for each day

An unfinished form belongs to a day. On a later day it becomes a new prescription dated today, unless the
doctor picked another date, so saving it leaves the earlier record as it was. Save checks the stored record
once more and replaces only one that was last saved today. Repeating a prescription takes the patient,
medicines, tests and notes from the record, and the prescriber's details and signature from the form as it
is now. The rule is in `src/rxDate.ts`.

## Checks on phones

The browser tests and unit tests run for every pull request. What only a phone can show is checked on a Mac, in the release version of the app
with made-up patients:

```sh
npm run test:iphone                       # all but the store pictures
npm run test:iphone -- Lock Tour          # some of them
npm run test:iphone -- --ipad Store       # pictures for the App Store
npm run test:android -- reminders restart
npm run test:android -- store             # pictures for Google Play
```

`--build` makes the iPhone app again first. The Android ones use the app of `./gradlew assembleRelease`, start the emulator without keeping
anything that is done in it, and stop if one is already running. Each case starts with a fresh app and leaves pictures. `phone-tests/` has all cases.
`Demo` goes to the public test server.

## Making the store versions

On a Mac with Xcode, the Android SDK and [codemagic-cli-tools](https://github.com/codemagic-ci-cd/cli-tools). There is no build service, and
the apps get no updates outside the stores.

```sh
npm run release -- build                      # checks, then both apps into ~/Documents/Rx Builder builds
npm run release -- upload ios --yes-upload     # to TestFlight
npm run release -- upload android --yes-upload # a draft on the internal track
```

`build` stops unless everything is committed and is what `origin/main` has. `--any-branch` makes a trial build. It never uploads. `upload`
does nothing without `--yes-upload`, and sends nothing for review. Raise `version`, `buildNumber` and `versionCode` in `app.json` first: the
stores take each number once.

The iPhone version is signed with the App Store profile and the certificate on the Mac. The rest is in `~/.config/rx-builder/release.env`,
readable by the owner only (`chmod 600`). It holds places and names, no passwords:

```
ANDROID_KEYSTORE_FILE=
ANDROID_KEY_ALIAS=
ANDROID_KEYSTORE_PASSWORD_FILE=
APP_STORE_CONNECT_ISSUER_ID=
APP_STORE_CONNECT_KEY_IDENTIFIER=
APP_STORE_CONNECT_PRIVATE_KEY_FILE=
GOOGLE_PLAY_CREDENTIALS_FILE=
```

What is missing is named, and the build is then marked NOT SIGNED.

## Support on Ko-fi

The goal is whatever is on Ko-fi now. No title, amount or percentage is written down in this project.

1. `/support.json` on the website is answered by `api/goal.ts`, which reads Ko-fi's own goal bar. The website's network keeps an
   answer for 5 minutes. If Ko-fi cannot be read the answer is an error, never an old or made-up amount.
2. A phone asks the website when the app opens, at most once an hour (version 1.0.0: twice a day), and keeps the last good answer. It
   shows that for up to 14 days, with its date. Reminders need an answer of the last 24 hours. A failed answer changes nothing.
   The phone itself never contacts Ko-fi before someone taps Support.

Taking the goal off Ko-fi hides the bar in the app and cancels planned notifications. Any goal that is set there is shown.

The address of the goal bar is the setting `KOFI_GOAL_BAR` of the Vercel project (`sa_...`, from Ko-fi, Stream alerts, Goal overlay).
It is not in this repository because the same code opens the messages of givers. If it is renewed on Ko-fi, change it there too.

The website https://philhealth-port.web.app reads `/support.json` too. The file is public. The header in `vercel.json` only lets pages of that one other website read it in a browser, and no other path has it.

`DONATIONS` in `src/support/support.ts` turns all of it on or off for each platform.

## What is encrypted

Android and iOS: everything, with SQLCipher. If the build lacks SQLCipher the app refuses to save.

- Saved patients are in a file of their own. Its random key is given out only after a face or fingerprint was
  recognised (Keychain or Keystore), or is unwrapped with the passphrase, as in browsers. The code of the phone does not open them.
- Without a passphrase, a face or fingerprint added to the phone later opens them too: otherwise adding one would
  destroy the only copy. With a passphrase, a new one asks for the passphrase once. On Android, removing the screen lock
  destroys the key, so then only the passphrase or a backup helps.
- The app locks with the Lock button, after 15 minutes without use, in the background too, and when it is closed. The
  patient of the unfinished form is sealed so that only the unlocked app can read it. The list of open apps shows no patient.
- Answers of record servers are never cached on the phone. Android and iCloud backups of the phone leave the files out.

Browsers: saved patients and prescriptions, always. Writing, printing and exporting need no
passphrase; the first Save asks for one.

- Each patient and each prescription is encrypted on its own with AES-256-GCM, a new random nonce every
  time, and tied to its place, so records cannot be swapped unnoticed.
- The key is random. It is stored only wrapped, under a key made from the passphrase with
  PBKDF2-HMAC-SHA256 and 600,000 rounds ([OWASP's figure](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html),
  read 2026-12-25), and again under a passkey if one is set up.
- Unlocked keys are in memory only and cannot be exported. Each tab, and each reload, asks again.
- Lock, 15 minutes without use, or locking in another tab forgets them. The unfinished form's patient and
  medicines then go into the encrypted store, even if the app was already locked, and come back after unlocking.

While the form is locked away, its page shows an Unlock button and cannot be printed.

A form that leaves the screen, by the lock or for another patient, is one of three (`fateOf` in `src/store/patientPart.ts`):

- **Over.** It was saved, all of it was sent to the health record, or it only names a patient of the record. There is a
  copy, so it is dropped. Any change after saving or sending makes it unfinished again.
- **Printed, sent as a page or saved as a picture, but not saved.** It is kept without a reminder.
- **Interrupted.** One line offers to unlock it, for a day, and only while no patient is on the form and no record is
  open. That it exists is noted as a time in the open. If the doctor starts on another patient, it is kept without a reminder.

What is kept is listed under Saved as "not saved", in one folded line, to open or discard. Nothing there is deleted by
itself, except a form whose content is saved for the same patient. Discarding asks nothing and has Undo. One form takes one
tap, or a swipe to the left on a touch screen. For several, tap them or drag down along the boxes, then discard them at once.
Discarding more while Undo is still shown adds to it.

Saved patients are selected the same way (`src/screens/saved/selection.tsx`), after Select, by holding a name on a touch
screen, or by the box beside a name with a mouse. Deleting them
asks once, with their names, and cannot be undone. Back and Escape end the selecting first. This follows Apple's
[alerts](https://developer.apple.com/design/human-interface-guidelines/alerts),
[undo](https://developer.apple.com/design/human-interface-guidelines/undo-and-redo) and
[gestures](https://developer.apple.com/design/human-interface-guidelines/gestures), and Google's
[selection](https://m1.material.io/patterns/selection.html) and
[confirmation](https://m1.material.io/patterns/confirmation-acknowledgement.html): no question for what can be undone, one
for what cannot, and a button for everything a gesture does.

A kept form is FHIR R4 too (`src/store/keptForm.ts`): a Bundle with the Patient, a RequestGroup and one request with the status
`draft` for each line. If a form would not come back exactly as it was written, it is kept in the app's own format, and forms
that earlier versions kept that way are still read. The form on screen in a browser is the app's own working copy.

What is not protected in browsers:

- **The unfinished form while it is being written.** It is in localStorage, readable, so that it survives a
  crash. If the browser is closed, it stays there until the app is next opened after 15 minutes, or
  after 12 hours if there is no passphrase. After it is removed, the browser's own files can still
  contain old versions for a while: Chromium's did after closing and opening again, WebKit's did
  until the next start. The prescriber's details and signature always stay in localStorage.
- **What today's app stored**, `rxBuilderSave_v2` and `rxSignatureData`. This app never changes or deletes it.
- A weak passphrase. Someone with a copy of the browser's files can try as many as they like.
- An old copy of those files, which still opens with the passphrase of that time. Changing the
  passphrase does not make a new data key.
- Script running in this page, or a browser extension that may read it, while unlocked.
- How many patients and prescriptions there are, their sizes, and which prescriptions belong to the same
  unnamed patient.
- Pictures and pages that were saved, shared or printed.

A forgotten passphrase cannot be recovered. Browsers may also delete a site's data when space is short or
the site is not used for long. The app asks the browser to keep it. A backup file is the only second copy.

## Backup and export

Under Saved, once unlocked. The app never sends a file anywhere: it asks where to save it.

- **Backup**: one `.rxbackup` file with everything, also signatures. It is a compact JWE ([RFC 7516](https://www.rfc-editor.org/rfc/rfc7516)),
  so any JOSE tool opens it with the passphrase: `PBES2-HS256+A128KW` with 600,000 rounds and `A256GCM`. The settings and the version
  are in its header. The passphrase is normalised to NFKC. Inside is the ZIP described next. Phones and browsers read each other's.
- **Export for another system**: the same ZIP, not encrypted, without signatures unless chosen. The app cannot restore from it.

The ZIP uses the *file format* of the [FHIR Bulk Data Access guide 4.0.0](https://hl7.org/fhir/uv/bulkdata/): NDJSON, one type per file, and
`manifest.json`. It does not implement the guide's export operation. The one difference: `url` in the manifest is a file name beside it, because
no server is involved. The app's own extensions are described in `public/fhir`, written by `scripts/build-fhir-definitions.mts` and served at their addresses.

Restoring reads and checks the whole file first, shows what it would do, and then writes all or nothing. It adds, and never deletes. Where a
record differs, the one saved last stays, and the clinician sees which. Each record is read as a form and written again, so nothing the app would
not write itself comes in. Records of the demo are never saved, so they are in no backup.

What a backup does not protect: a weak passphrase, and the copies in whatever place the clinician chose.

The drug list is public and not encrypted anywhere.
