# Rx Builder

> The live site is built from [`expo-app`](expo-app/README.md), which adds lab requests, encrypted saved patients and voice
> entry. The rest of this page describes the earlier app at the root of this repository, which is kept and still works.

A modern, **mobile-first prescription builder** with integrated Philippine FDA drug search. Built with pure vanilla JavaScript — no frameworks, no build step, no backend required. Designed for healthcare professionals who need fast, offline-capable drug lookup and prescription generation.

<table border="0">
  <tr>
    <td><img src="images/medication_search.png" alt="Medication search" width="400"></td>
    <td><img src="images/prescription.png" alt="Prescription builder" width="400"></td>
  </tr>
</table>

## Features

- **Dual Data Sources**: Load from FHIR terminology server (online) or local CSV (offline)
- **Smart Caching**: IndexedDB storage for instant offline access after first load
- **Background Updates**: Automatically checks for new data when online
- **Smart Search**: Cross-field search (e.g., "Amlo Exfo" finds Amlodipine + Exforge)
- **Prescription Builder**: Add medications, set quantities, directions, notes
- **Live Preview**: See formatted prescription as you build
- **Print/PDF Ready**: Optimized print stylesheet for professional output
- **Draft Save/Load**: Persist prescriptions to browser localStorage
- **Mobile Optimized**: Bottom navigation, responsive cards, touch-friendly UI
- **PWA Support**: Install as a progressive web app for offline use
- **Privacy First**: All processing happens client-side; see Privacy & Security

## Quick Start

Open `index.html` in any modern browser, or deploy to Vercel for instant access.

```bash
# Optional: Install dependencies for FHIR terminology tools
bun install

# Generate FHIR terminology files from CSV
bun run generate-fhir-terminology.ts
```

## Architecture

Rx Builder follows a **deliberately minimal, client-only architecture** with zero external runtime dependencies. The entire application runs in a single HTML file with vanilla JavaScript and CSS.

### Module Relationships

```
┌────────────────────────────────────────────────────────────────────┐
│                        index.html                                  │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐     │
│  │  View: Search   │  │   View: Rx      │  │  View: About    │     │
│  │  ─────────────  │  │   ──────────    │  │  ────────────   │     │
│  │                 │  │                 │  │                 │     │
│  │ • Upload Area   │  │ • Prescriber    │  │ • How It Works  │     │
│  │ • Search Bar    │  │   Info Form     │  │ • FHIR Server   │     │
│  │ • Filters       │  │ • Patient Form  │  │   Details       │     │
│  │ • Results List  │  │ • Quick Add     │  │ • Privacy Info  │     │
│  │ • Pagination    │  │ • Rx Items List │  │                 │     │
│  │                 │  │ • Live Preview  │  │                 │     │
│  │                 │  │ • Print Actions │  │                 │     │
│  └────────┬────────┘  └────────┬────────┘  └─────────────────┘     │
│           │                    │                                   │
│           └────────────────────┘                                   │
│                     │                                              │
│                     ▼                                              │
│           ┌─────────────────────┐                                  │
│           │  Bottom Navigation  │                                  │
│           │  (switchTab)        │                                  │
│           └────────┬────────────┘                                  │
│                    │                                               │
└────────────────────┼───────────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        main.js                                      │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │                    CORE MODULES                              │   │
│  │                                                              │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │   │
│  │  │ Data Loading │  │ Search/Index │  │  Rx Manager  │        │   │
│  │  │ ──────────── │  │ ──────────── │  │ ──────────── │        │   │
│  │  │              │  │              │  │              │        │   │
│  │  │ initCSVLoad()│  │ initSearch() │  │ initRxForm() │        │   │
│  │  │ tryFHIRLoad()│  │ buildQuick   │  │ addRxItem()  │        │   │
│  │  │ parseAndLoad │  │   Index()    │  │ removeItem() │        │   │
│  │  │   CSV()      │  │ filterAnd    │  │ updateQty()  │        │   │
│  │  │ convertFHIR  │  │   Render()   │  │ updateDir()  │        │   │
│  │  │   Concepts.. │  │ sortResults()│  │ saveDraft()  │        │   │
│  │  │              │  │ renderCards()│  │ loadDraft()  │        │   │
│  │  │              │  │ renderTable()│  │ clearItems() │        │   │
│  │  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘        │   │
│  │         │                 │                 │                │   │
│  │         └─────────────────┼─────────────────┘                │   │
│  │                           │                                  │   │
│  │                           ▼                                  │   │
│  │                  ┌─────────────────┐                         │   │
│  │                  │  SHARED STATE   │                         │   │
│  │                  │  (state object) │                         │   │
│  │                  └─────────────────┘                         │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │                   UTILITY MODULES                            │   │
│  │                                                              │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │   │
│  │  │   Toast UI   │  │  Navigation  │  │ Print System │        │   │
│  │  │ ──────────── │  │ ──────────── │  │ ──────────── │        │   │
│  │  │              │  │              │  │              │        │   │
│  │  │ showToast()  │  │ switchTab()  │  │ doPrint()    │        │   │
│  │  │ clearToasts()│  │ initNav()    │  │ copyRx()     │        │   │
│  │  │              │  │              │  │ #rxPrint     │        │   │
│  │  └──────────────┘  └──────────────┘  └──────────────┘        │   │
│  │                                                              │   │
│  │  ┌──────────────┐  ┌──────────────┐                          │   │
│  │  │   Helpers    │  │   Parsers    │                          │   │
│  │  │ ──────────── │  │ ──────────── │                          │   │
│  │  │              │  │              │                          │   │
│  │  │ escapeHTML() │  │ CSVToArray() │                          │   │
│  │  │ debounce()   │  │ parseCSV()   │                          │   │
│  │  │ $, $$ DOM    │  │              │                          │   │
│  │  └──────────────┘  └──────────────┘                          │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

**For detailed architecture documentation including data flows, state machines, and pipeline diagrams, see [ARCHITECTURE.md](ARCHITECTURE.md).**

### Architecture Highlights

- **Zero-dependency, vanilla JavaScript** approach
- **Single-file application** structure (`index.html` + `main.js` + `styles.css`)
- **Client-side FHIR terminology** consumption via `tx.fhirlab.net`
- **Dual offline/online data loading** strategy with automatic fallback
- **IndexedDB caching layer** for persistent offline storage of 34K+ drug records
- **Background update checking** with silent cache refresh
- **State management** through a central `state` object
- **Search indexing** for performance on 34K+ records

### Caching Strategy

The app implements a sophisticated multi-layer caching system for optimal offline/online experience:

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CACHING LAYERS                               │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │                    INDEXEDDB CACHE                          │    │
│  │                   (Persistent Storage)                        │    │
│  │                                                             │    │
│  │  • Stores complete drug dataset (~34K records)              │    │
│  │  • Version metadata tracks data freshness                   │    │
│  │  • Automatic fallback when network unavailable              │    │
│  │  • Cached data survives browser restarts                    │    │
│  └─────────────────────────────────────────────────────────────┘    │
│                              ▲                                      │
│                              │                                      │
│  ┌───────────────────────────┼───────────────────────────────┐      │
│  │         MEMORY CACHE      │                               │      │
│  │         (Runtime)         │                               │      │
│  │                           │                               │      │
│  │  • DOM element cache      │                               │      │
│  │  • Template cache         │                               │      │
│  │  • Search quick index     │                               │      │
│  └───────────────────────────┼───────────────────────────────┘      │
│                              │                                      │
│                              ▼                                      │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │                    LOCALSTORAGE                             │    │
│  │                   (User Data Only)                          │    │
│  │                                                             │    │
│  │  • Prescription drafts (rxBuilderSave_v2)                   │    │
│  │  • User preferences (future)                                │    │
│  └─────────────────────────────────────────────────────────────┘    │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

**Cache Update Flow:**
1. On startup: Load from IndexedDB cache immediately for instant availability
2. Background check: Query FHIR server version or CSV last-modified date
3. If stale: Fetch new data and update cache silently (no disruption to user)
4. If offline: Continue using cached data seamlessly

## File Structure

```
searchmedsfda/
├── index.html              # Main application (single file)
├── main.js                 # All JavaScript logic (~1500 lines)
├── styles.css              # All styles (mobile-first, responsive)
├── ALL_DrugProducts.csv    # Old Local drug database (CSV) Sept 2025
├── Combined_All_CPR.csv    # Updated Local drug database (CSV)
├── ARCHITECTURE.md         # Detailed technical documentation
├── generate-fhir-          # FHIR terminology generator
│   terminology.ts          # (Converts CSV → FHIR resources)
│
├── cleanup-terminology.ts  # Cleanup script for FHIR server
│
├── fhir-terminology/       # Generated FHIR resources
│   ├── ph-fda-codesystem.json   # ~48MB, 34K+ concepts
│   ├── ph-fda-valueset.json     # ValueSet definition
│   └── summary.json             # Generation statistics
│
├── FHIR_TERMINOLOGY_       # Documentation for FHIR
│   UPLOAD.md               # server integration
│
├── package.json            # Node/Bun dependencies
├── tsconfig.json           # TypeScript config
└── images/                 # Screenshots for README
    ├── medication_search.png
    └── prescription.png
```

## Data Sources

### Option 1: FHIR Terminology Server (Online)

The app connects to `tx.fhirlab.net/fhir` (powered by Ontoserver on FHIRLab) to fetch the complete Philippine FDA drug database using FHIR R4 terminology resources.

**Resources:**
- **CodeSystem** (`TestPHFDACPRCS`): Contains all 34,000+ drug products with properties
- **ValueSet** (`TestPHFDACPRVS`): Defines the complete set of valid codes

**Direct Links:**
- 👉 CodeSystem: https://tx.fhirlab.net/fhir/CodeSystem/TestPHFDACPRCS
- 👉 ValueSet: https://tx.fhirlab.net/fhir/ValueSet/TestPHFDACPRVS

**Properties per Concept:**
- `genericName` - Generic/INN name
- `brandName` - Brand name
- `dosageStrength` - Strength/concentration
- `dosageForm` - Tablet, Injection, etc.
- `classification` - RX, OTC, etc.
- `manufacturer` - Drug manufacturer
- `expiryDate` - Registration expiry

### Option 2: CSV File (Offline)

Load the `ALL_DrugProducts.csv` file locally for complete offline operation. The CSV parser handles:
- Quoted fields with embedded commas
- Header mapping
- Automatic type conversion
- Drag-and-drop file loading

### How it uses FHIR, FHIRLab and SNOMED CT

- **Drug list**: published as a FHIR R4 `CodeSystem` on the terminology server of [FHIRLab](https://fhirlab.net), which runs Ontoserver. The app asks for its version, and downloads it only when it is newer.
- **Spoken medicines**: names that were said are checked against the substances in [SNOMED CT](https://www.snomed.org) with an ECL query to the same server.
- **Without the server** the app goes on with the list it has, and says that spoken names were not checked. Shorthand in directions is read inside the app, without the server and without SNOMED CT.

When FHIRLab is down, spoken names are checked on the public [Ontoserver of CSIRO](https://ontoserver.csiro.au) instead. The drug list has no second server: the app keeps the one it has.

No SNOMED CT content is in this repository. SNOMED CT® is a registered trademark of SNOMED International. FHIR® is a registered trademark of Health Level Seven International. This project is not connected with or endorsed by them or FHIRLab.

## Development

```bash
# Install dependencies
bun install

# Generate FHIR terminology from CSV
bun run generate-fhir-terminology.ts

# Cleanup FHIR server (if needed)
bun run cleanup-terminology.ts
```

### FHIR Terminology Generation

The `generate-fhir-terminology.ts` script converts the CSV drug database into standard FHIR R4 terminology resources:

1. Reads `Combined_All_CPR.csv`
2. Maps columns to FHIR CodeSystem properties
3. Generates unique codes (Registration Numbers)
4. Outputs:
   - `fhir-terminology/ph-fda-codesystem.json` (~48MB)
   - `fhir-terminology/ph-fda-valueset.json`
   - `fhir-terminology/summary.json`

See `FHIR_TERMINOLOGY_UPLOAD.md` for upload instructions to the FHIR server.

## Deployment

Since the app is a single HTML file with no build step:

**Deploy to Vercel:**

1. Push to GitHub (if not already done)
2. Deploy via Vercel CLI:
   ```bash
   npm i -g vercel
   vercel
   ```
3. Or use the Vercel dashboard at [vercel.com](https://vercel.com) to import your repo

No build configuration needed. Vercel auto-detects it as a static site.

**Other Options:**
- **Static Host**: Upload `index.html`, `styles.css`, `main.js`
- **Local**: Open `index.html` in browser

## Privacy & Security

- **What you type stays on the device**: The Privacy section in About names the exceptions, such as checking the names of spoken medicines
- **Visits are counted without cookies**: Vercel Web Analytics and Speed Insights get the plain address, the referring site and the `id` or classes of the element a speed was measured on, never what is typed. See `expo-app/src/visits.web.ts`
- **IndexedDB**: Caches public FDA drug database locally for offline use
- **LocalStorage**: Stores your prescription drafts only
- **FHIR server**: Read-only access to public terminology server
- **CSV files**: Never uploaded anywhere

## Contributing

PRs welcome for:
- Search improvements
- UI/UX enhancements
- Accessibility improvements
- Additional export formats

## Version Management

The app version is automatically derived from the git commit date:

```
Version Format: YYYY.MM.DD
Example: 2026.03.22
```

To update the version when deploying:

```bash
# Get the current version from git
git log -1 --format="%cd" --date=format:"%Y.%m.%d"

# Update version in these files before committing:
# - index.html (appVersion span)
# - manifest.json (version field)
# - sw.js (CACHE_VERSION constant)
```

**Service Worker Cache:** The service worker uses a separate cache version (`CACHE_VERSION` in `sw.js`). Increment this manually when deploying new static assets to force client updates.

## License

Copyright © 2025-2026 Thomas Reyes. Licensed under the GNU Affero General Public License, version 3 only (`AGPL-3.0-only`): see [LICENSE](LICENSE). You may use, study, change and share this app. If you share it, or let others use a changed version over a network, you must offer them its source code under the same licence.

The licence does not cover the work of others. FDA Philippines, PhilHealth and price data, laboratory names, LOINC, SNOMED CT, the fonts and the bundled packages keep their own terms: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

There is no warranty. The app helps with writing, and the prescriber stays responsible for every prescription and request.

---

**Data Source**: FDA Philippines Drug Products Database
**FHIR Server**: FHIRLab / tx.fhirlab.net (powered by Ontoserver)
**Developer**: Thomas Reyes
