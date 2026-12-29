# Third-party notices

Rx Builder is licensed under the GNU Affero General Public License, version 3 only (see [LICENSE](LICENSE)).
That licence covers the work of this project. It does not cover the work and data of others listed here, which keep their own terms.

## Data

The medicine, price, benefit and laboratory data come from others. This project claims no rights over that data and gives none: check the terms of each source before you reuse it.

| Data | Files | Source and terms |
|---|---|---|
| Registered medicines | `ALL_DrugProducts.csv`, `Combined_All_CPR.csv`, `fda_harvested_products.csv` and the lists built from them | Food and Drug Administration, Philippines |
| Outpatient medicine benefit | `expo-app/data/yakap.tsv`, `expo-app/data/yakap-meaning.tsv` | Philippine Health Insurance Corporation (PhilHealth) |
| Highest retail prices | `expo-app/data/mrp.tsv` | Executive Orders 104 and 155, Philippines |
| Shop prices | `expo-app/data/prices.tsv` | The public web pages of the pharmacies named in the file. See `expo-app/data/PRICES.md` |
| Names of laboratory tests and packages | `expo-app/labs/packages.tsv`, `expo-app/labs/directory.tsv`, and the names in `expo-app/labs/tests.tsv` that refer to a provider's guide | The laboratories named there. See `expo-app/labs/README.md` |
| Laboratory codes | `expo-app/labs/loinc.tsv` | LOINC, see below |
| Vaccine codes | `expo-app/src/fhir/cvx.ts` | CVX, Centers for Disease Control and Prevention, a product of the United States Government. It does not endorse this project |
| Codes of ingredients | `expo-app/terminology/rxnorm.json` and the terminology service made from it | RxNorm, U.S. National Library of Medicine, only the names and codes that the Library made itself. This product uses publicly available data from the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product |
| Words of medical devices | `expo-app/item-kinds/device-words.tsv` | The FDA Philippines list above, device names of openFDA (public domain), and HCPCS Level II, Centers for Medicare & Medicaid Services. See `expo-app/item-kinds/README.md` |
| Abbreviations and their meanings | `expo-app/sig-shorthand/abbreviations.tsv.gz`, `expo-app/sig-shorthand/ranked.tsv.gz` and the lists built from them | SPECIALIST Lexicon and the Medical Abbreviation and Acronym Meta-Inventory, see below |
| Names of spoken medicines | Read from a terminology server while the app is used. None of it is in this repository | SNOMED CT, © SNOMED International. Use may need a licence in your country: https://www.snomed.org |

Company and product names belong to their owners. Naming them does not mean that they support this project.

### LOINC

This material contains content from LOINC (http://loinc.org). LOINC is copyright © Regenstrief Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC) Committee and is available at no cost under the license at http://loinc.org/license. LOINC® is a registered United States trademark of Regenstrief Institute, Inc.

The licence is in `expo-app/labs/LOINC-LICENSE.txt`.

### Abbreviations

- Table LRABR of the SPECIALIST Lexicon, 2026 release, from the SPECIALIST NLP Tools, National Library of Medicine, a product of the United States Government. The terms are in `expo-app/sig-shorthand/NLM-TERMS.txt`.
- Medical Abbreviation and Acronym Meta-Inventory 1.0.0, Columbia University (https://github.com/lisavirginia/clinical-abbreviations), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Both were changed: put together, shortened and put in order. `expo-app/sig-shorthand/README.md` says how. Neither source endorses this project.

## Fonts

SIL Open Font License 1.1. The licences are beside the fonts, in `fonts/` and `expo-app/assets/fonts/`. Parts of these fonts are also inside `expo-app/src/rx-page/font.generated.ts`.

| Font | Copyright |
|---|---|
| Arimo | 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo) |
| Open Sans | 2020 The Open Sans Project Authors (https://github.com/googlefonts/opensans) |
| Roboto Condensed | 2011 Google Inc. |

## Code and drawings kept in this repository

MIT License.

| Work | Copyright | Where |
|---|---|---|
| html-to-image 1.11.11 | © 2017-2023 W.Y. | `vendor/html-to-image/`, with its licence |
| signature_pad 5.1.10 | © 2018 Szymon Nowak | `vendor/signature_pad/`, with its licence |
| Feather icons: some outlines are the same | © 2013-2023 Cole Bemis | `index.html`, `expo-app/src/ui/icons.ts` |

## Packages inside the app

MIT License, unless noted. The packages are not in this repository. They are installed when the app is built.

| Package | Copyright |
|---|---|
| React, React DOM, Scheduler, React Native and its `@react-native` packages, flow-enums-runtime, fbjs, invariant, regenerator-runtime, react-native-webview | © Meta Platforms, Inc. and affiliates (some: Facebook, Inc.) |
| Expo and its packages (`expo`, `expo-*`, `@expo/*`) | © 2015-present 650 Industries, Inc. (aka Expo) |
| react-native-web, styleq | © Nicolas Gallagher |
| react-native-svg | © 2015-2016 Horcrux |
| react-native-safe-area-context | © 2019 Th3rd Wave |
| @react-native-community/datetimepicker | © 2019 React Native Community |
| @babel/runtime | © 2014-present Sebastian McKenzie and other contributors |
| @ungap/structured-clone (ISC License) | © 2021 Andrea Giammarchi, @WebReflection |
| await-lock | © 2015-present James Ide |
| base64-js | © 2014 Jameson Little |
| css-in-js-utils | © 2017 Robin Frischmann |
| escape-string-regexp | © Sindre Sorhus |
| expo-speech-recognition | © 2024 jamsch |
| fflate | © 2026 Arjun Barrett |
| jose | © 2018 Filip Skokan |
| hyphenate-style-name (BSD 3-Clause License) | © 2015 Espen Hovlandsdal |
| inline-style-prefixer | © 2015 Robin Frischmann |
| memoize-one | © 2019 Alexander Reardon |
| nullthrows | © 2016 Andres Suarez |
| postcss-value-parser | © Bogdan Chadkin |
| promise | © 2014 Forbes Lindesay |
| qrcode-generator | © 2009 Kazuhiko Arase |
| stacktrace-parser | © 2014-2019 Georg Tavonius |
| whatwg-fetch | © 2014-2023 GitHub, Inc. |
| whatwg-url-minimum | © Phil Pluckthun |

The Android and iPhone apps also contain:

| Work | Licence |
|---|---|
| Hermes, Yoga, Fresco, SoLoader, fbjni | MIT License, © Meta Platforms, Inc. and affiliates |
| SQLite | Public domain |
| SQLCipher | BSD-style licence, © Zetetic LLC |
| OpenSSL 3 (Android) | Apache License 2.0, © The OpenSSL Project Authors |
| AndroidX, Kotlin, OkHttp, Okio, Guava (Android) | Apache License 2.0 |
| Glide (Android) | BSD, MIT and Apache License 2.0, © Google LLC |
| Bolts (Android) | MIT License |
| zstd-jni (Android) | BSD 2-Clause License |
| libwebp (Android) | BSD 3-Clause License, © Google LLC |
| giflib (Android) | MIT License |
| Google Play Age Signals and Google Play services Basement and Tasks (Android) | [Android Software Development Kit License](https://developer.android.com/studio/terms), © Google LLC. Not open source, so the full text is at that address and not here. They ask Google Play for the age range where a law wants that (`expo-app/modules/local-only/android/build.gradle`) |

The full texts of the open source licences are in `expo-app/licences/`, and in the app under About, Licences.

## Licence texts

### MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### ISC License

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

### BSD 3-Clause License (hyphenate-style-name)

Copyright (c) 2015, Espen Hovlandsdal. All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
