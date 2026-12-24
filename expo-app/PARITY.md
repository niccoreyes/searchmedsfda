# What the Expo version does, compared with today's app

"Today" means `index.html`, `main.js`, `styles.css` and `sw.js` at the root of this repository.

- **Works**: in this version now.
- **Straightforward**: not built. The parts are documented and the work is ordinary.
- **Hard**: not built, and there is a specific obstacle.
- **Lost**: would not exist, or only on some platforms.

"Phones" means the Android and iOS apps. The website also runs in phone browsers.

## Worse than today

1. **The website's own code is about four times larger.** The first screen needs 126 KB compressed
   (Brotli), against 31 KB today, plus 15 KB for today's picture library. React Native for Web and React are
   most of it, and that part does not shrink as features are left out.
2. **Search has no filters.** Veterinary products and devices appear among medicines, which today
   hides unless asked. "para" lists teriparatide and devices near the top.
3. **You cannot add a medicine that is not in the list, or correct a name, strength or form.**
4. **Clinic name, S2 number and notes have no fields**, so they are missing from the page.
5. **Search looks only at generic and brand names.** Today it also looks at manufacturer, category,
   classification, form and strength. "losartan 50" matches only when "50" is in a name.
6. **On the website, lists scroll inside a pane.** A phone browser's address bar does not shrink away,
   and find-in-page misses results that are not on screen, because only nearby rows exist.
7. **A signature can only be drawn.** Without upload, someone who cannot use a pointer cannot sign.
   Today they can upload one.
8. **Only the first 50 results can be reached.** There are no further pages.
9. **It needs a build step and 27 pinned packages (10 of them only for building and testing).** Today's files can be edited and served as
   they are. Expo releases have to be followed to keep phone builds working.

## Better than today

- It opens and works with no connection after one visit. Today `index.html`, `main.js` and `styles.css`
  are deliberately never cached, so the app itself does not open offline.
- The drug list ships with the app: 1.8 MB, searchable right after it arrives. Today a first visit
  downloads the full list from the terminology server; that took 1 min 51 s in one measurement, and today's
  code gives up after 2 minutes and falls back to a 24 MB CSV (about 2.6 MB compressed).
- Prescriptions are saved per patient as FHIR R4 resources, any number of them. Today there is one draft.
- The unfinished form is kept without pressing anything.
- Android and iOS apps come from the same code, and encrypt what they save.
- No code is loaded from another site. Today the picture library comes from a CDN.

## Finding a drug

| Today | Here | Notes |
| --- | --- | --- |
| Words in any order, any capitals | Works | Generic and brand only; same results as a plain scan of the whole list |
| Search in 7 columns | Straightforward | The other columns are already in the list file. Searching more text costs some speed and memory |
| Choose which column to search | Straightforward | A menu; React Native has no built-in one, so a [picker package](https://docs.expo.dev/versions/latest/sdk/picker/) or a row of buttons |
| Highlight the matching words | Straightforward | Nested [`Text`](https://reactnative.dev/docs/text#nested-text) |
| Lock to Rx only, OTC only, or generic only | Straightforward | The columns are in the list |
| Hide veterinary, supplements and devices, with switches | Straightforward | Do this before anyone uses the app. Copy today's rules exactly |
| Clear search, clear filters | Partly works | iOS shows a clear button; the website and Android do not |
| Pages, and 25/50/100/200 per page | Straightforward | [`FlatList`](https://reactnative.dev/docs/flatlist) can load more on scrolling |
| Total number of matches | Works | |
| Cards view | Works | |
| Table view, sorted by any column | Hard | There is no table in React Native. On the website, real `<table>` markup is needed for screen readers and for copying rows; phones need a different design |
| Rx, OTC and household remedy labels | Straightforward | |
| Expired and expiring-soon colours | Straightforward | The date is shown, without a warning |
| Tap anywhere on a card to add it | Lost by choice | The Add button is the only target, so text can be selected |
| Quick-add box beside the form, Enter adds the first match | Straightforward | On wide screens search sits beside the form; on phones it is another tab |
| "Not found" message | Works | |

## Drug list

| Today | Here | Notes |
| --- | --- | --- |
| Loads from the terminology server, falls back to the CSV | Replaced | The CSV is packed at build time; a newer server version is fetched when there is one |
| Kept on the device for next time | Works | IndexedDB on the website, a file on phones |
| Checks for a newer list in the background | Works | Compares versions; keeps the old list if anything fails. **On phones the update itself would freeze the app** while about 56 MB is read, because [Hermes](https://docs.expo.dev/guides/using-hermes/) has no worker for it. Better: publish the packed list and download that |
| Compares the CSV's date on GitHub | Lost | Not needed when the list ships with the app |
| Load your own CSV with a button | Straightforward | [`expo-document-picker`](https://docs.expo.dev/versions/latest/sdk/document-picker/); the CSV reader exists. Same freeze on phones |
| Drop a CSV onto the page | Website only | [Browser drag and drop](https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API); React Native for Web has no property for it, so it needs a listener |
| "Reload" the list by hand | Straightforward | |
| Shows source, number of drugs and date | Partly works | Number and version, not the source |

## Writing the prescription

| Today | Here | Notes |
| --- | --- | --- |
| Patient name, age, sex, address, date | Works | Date picker on the website. **Phones: typed as text**; [a picker package](https://docs.expo.dev/versions/latest/sdk/date-time-picker/) fixes it |
| Doctor name, licence, PTR, clinic address | Works | Adds specialty, email and phone |
| Clinic name, S2 number, notes | Straightforward | Fields, FHIR mapping and a place on the page |
| Drop the bracketed part of a generic name and brand "None" | Works | |
| Quantity and sig | Works | |
| Edit name, brand, strength, form | Straightforward | |
| Add a blank or custom medicine | Straightforward | FHIR allows a medicine with text and no code |
| Number, move up and down, duplicate, remove | Works | |
| Clear all, with a question first | Partly works | "New" clears patient and medicines, keeps the doctor, and does **not** ask first |
| Count on the tab | Works | |
| Live text preview | Lost by choice | "View page" shows the real page |
| Draw a signature, clear it, remember it | Works | Kept as lines, so it prints sharply |
| Upload a signature picture | Straightforward | [`expo-image-picker`](https://docs.expo.dev/versions/latest/sdk/imagepicker/). The page and FHIR mapping accept only lines now, so both need a second kind |
| Save draft and load draft | Replaced | The form is kept by itself; "Save" adds the patient to Saved |
| Pop-up messages | Replaced | A status line that screen readers announce |

## Getting it out

| Today | Here | Notes |
| --- | --- | --- |
| Print, or save as PDF from the print window | Works | [`expo-print`](https://docs.expo.dev/versions/latest/sdk/print/) on phones |
| Save as picture | Works | 1545 x 1999. Website downloads a file; phones open the share sheet |
| Share a PDF | Phones only | New. Today neither has it |
| Copy as text | Straightforward | [`expo-clipboard`](https://docs.expo.dev/versions/latest/sdk/clipboard/). Its page warns about WebKit: copy at once on the press, without waiting for anything first |

## The app itself

| Today | Here | Notes |
| --- | --- | --- |
| Share window with copy link | Straightforward | [`Share`](https://reactnative.dev/docs/share) or [`navigator.share`](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) |
| QR code | Straightforward | Today the picture comes from another site. Ship a picture instead: the address never changes |
| Install to home screen | Partly works | The website can be installed from the browser's menu. The in-app button and the instructions per device are missing; [`beforeinstallprompt`](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event) exists only in some browsers, as today |
| About page, version, tips, privacy | Straightforward | Text |
| "Check for updates" button | Partly works | An "Update ready: reload" button appears by itself. There is no button to ask |
| Always the newest app after a reload | Changed | The kept copy opens first and the new one waits for that button. That is the price of working offline |
| App updates on phones | Hard | New versions go through the stores, or [`expo-updates`](https://docs.expo.dev/versions/latest/sdk/updates/) with a server to host them |
| Link previews in chat apps (Open Graph) | Straightforward | Tags in `public/index.html` |
| Works by opening the files, no build | Lost | |

## Data already on people's devices

The browser keeps data per web address. If this version is published at **the same address**, it can read
everything today's app stored. At any other address, including a preview address, it can read none of it.
Nothing is imported yet.

| Stored today | What to do |
| --- | --- |
| `localStorage` `rxBuilderSave_v2`: the draft | Read once at first start. Most fields match. `clinic`, `s2` and `rxNotes` have nowhere to go until those fields exist, so add them first. `rxDate` is already `YYYY-MM-DD`; sex must be matched to `male` or `female` |
| `localStorage` `rxSignatureData`, and `signature` in the draft: a PNG | Needs picture signatures first (see above). A drawing cannot be turned back into lines |
| IndexedDB `rxBuilderDB`: the drug list | Do not import. Delete it after the first successful start, to free the space |
| A CSV the user loaded, in the same database | It would be replaced by the shipped list. Say so on screen |
| Caches named `rx-builder-*` | Already removed by the new `sw.js`, which replaces the old one at the same address |

This version uses its own names (`rx-expo-…`), so it does not change the old draft or signature. Keep them for a few releases: going
back to today's app then finds them as they were. Going back also needs today's `sw.js` at the same address, so
browsers drop the kept copy; a returning visitor may see the new app once more before that happens.

A phone app cannot read what a browser stored. Moving a draft there needs an export file or a link.

Safari can delete a site's stored data after a time without visits, today and here.
[`navigator.storage.persist()`](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist) asks
the browser not to. That matters more once patients are saved, and this version does not ask yet.

## Privacy

- Website: saved patients are **not encrypted**, as today's draft is not. There can now be many of them
  on one shared computer, and there is no delete button yet. Add one before real use.
- Phones: saved patients and the unfinished form are encrypted ([SQLCipher](https://docs.expo.dev/versions/latest/sdk/sqlite/),
  key in the [Keychain or Keystore](https://docs.expo.dev/versions/latest/sdk/securestore/)). Pictures and PDFs made for sharing are
  ordinary files in the app's private cache and are not removed afterwards.

## Not checked

- Phone browsers and phone keyboards on real devices; autofill; copy and paste
- VoiceOver, TalkBack and other screen readers. Only names and roles were checked
- Installing to the home screen, and the update button
- Printing on paper
- Phones with no connection, and a list update on phones
- Typing, touch and the signature pad on iOS. On Android they were tried in an emulator
