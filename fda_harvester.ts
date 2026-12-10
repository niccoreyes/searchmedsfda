#!/usr/bin/env bun
/**
 * FDA Philippines Drug Product Harvester
 *
 * Downloads the FDA Philippines verification registry and writes the drug,
 * medical-device and food-supplement registrations to a CSV in the
 * Combined_All_CPR.csv column layout.
 *
 * Strategy (2026-12): the verification API is a LIKE search and accepts the
 * SQL wildcard, so a single `q=%%%` request returns the whole registry
 * (~330 MB JSON, ~2-3 minutes). That replaces the old letter-by-letter
 * drill-down (1,200+ requests, several hours), which no longer works because
 * the API now rejects search terms shorter than 3 characters.
 *
 * If the bulk request fails, the harvester falls back to a prefix sweep
 * (`A%%` .. `Z%%`, drilling down to `AA%` etc. on errors) that respects the
 * 3-character minimum.
 *
 * Usage:
 *   bun run fda_harvester.ts start                     # download + build CSV
 *   bun run fda_harvester.ts start --from-snapshot F   # rebuild CSV from a saved raw download
 *   bun run fda_harvester.ts status                    # show last run summary
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, renameSync } from "fs";
import { dirname } from "path";
import { parse } from "csv-parse/sync";

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  API_BASE_URL: "https://verification.fda.gov.ph/api/search",
  BULK_QUERY: "%%%",
  MIN_QUERY_LENGTH: 3,
  CSV_FILE: "fda_harvested_products.csv",
  LOG_FILE: "fda_harvester.log",
  SUMMARY_FILE: "fda_harvester_state.json",
  // Raw API download, kept out of git (large). Lets the CSV be rebuilt offline.
  SNAPSHOT_FILE: ".cache/fda_registry_snapshot.json",
  BULK_TIMEOUT_MS: 15 * 60 * 1000,
  QUERY_TIMEOUT_MS: 5 * 60 * 1000,
  MAX_RETRIES: 3,
  DELAY_MS: 1500, // between fallback requests, to be gentle on the server
  MAX_FALLBACK_DEPTH: 3, // A%% -> AA% -> AAA
};

const REQUEST_HEADERS = {
  Accept: "application/json",
  // The site returns 403 to non-browser user agents.
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
  Referer: "https://verification.fda.gov.ph/",
};

// ============================================================================
// LOGGING
// ============================================================================

function log(message: string) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  appendFileSync(CONFIG.LOG_FILE, line + "\n");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ============================================================================
// TYPES
// ============================================================================

type CDRRRecord = {
  registration_number: string;
  generic_name: string;
  brand_name: string;
  dosage_strength: string;
  dosage_form: string;
  classification: string;
  packaging: string;
  manufacturer: string;
  country_of_origin: string;
  trader: string | null;
  importer: string;
  distributor: string;
  app_type: string;
  issuance_date: string;
  expiry_date: string;
  pharmacologic_category: string;
};

type FDAFoodProduct = {
  ACCOUNTCODE: string;
  PRODUCT_NAME: string;
  BRAND_NAME: string;
  TYPE_FOOD_PRODUCT_LABEL: string;
  COMPANY_NAME: string;
  DATE_VALIDITY: string;
  APPLICATION_TYPE_LABEL: string;
  IS_CANCELED: string;
};

type CprCdrrhrRecord = {
  registration_number: string;
  product_name: string;
  manufacturer: string;
  country_of_origin: string;
  trader: string | null;
  distributor: string;
  issuance_date: string;
  expiry_date: string;
};

type RegistrySnapshot = {
  cdrr?: CDRRRecord[];
  cpr_cdrrhr?: CprCdrrhrRecord[];
  fdafoodproducts?: FDAFoodProduct[];
  [key: string]: unknown;
};

// ============================================================================
// API
// ============================================================================

function padQuery(query: string): string {
  // The API rejects terms shorter than 3 characters; `%` is a LIKE wildcard,
  // so "A" and "A%%" match the same records.
  return query.padEnd(CONFIG.MIN_QUERY_LENGTH, "%");
}

async function fetchQuery(query: string, timeoutMs: number): Promise<RegistrySnapshot> {
  const url = `${CONFIG.API_BASE_URL}?q=${encodeURIComponent(padQuery(query))}`;

  for (let attempt = 1; attempt <= CONFIG.MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();
    try {
      log(`Querying "${padQuery(query)}" (attempt ${attempt}/${CONFIG.MAX_RETRIES})`);
      const response = await fetch(url, { signal: controller.signal, headers: REQUEST_HEADERS });
      const text = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
      const data = JSON.parse(text) as RegistrySnapshot;
      if (typeof data !== "object" || data === null) throw new Error("Unexpected response shape");
      for (const key of ["cdrr", "cpr_cdrrhr", "fdafoodproducts"] as const) {
        if (!Array.isArray(data[key])) throw new Error(`Unexpected response shape (no ${key} list)`);
      }
      log(
        `  ok in ${((Date.now() - started) / 1000).toFixed(1)}s, ${(text.length / 1e6).toFixed(1)} MB: ` +
          `cdrr=${data.cdrr.length}, cpr_cdrrhr=${data.cpr_cdrrhr?.length ?? 0}, ` +
          `fdafoodproducts=${data.fdafoodproducts?.length ?? 0}`
      );
      return data;
    } catch (error) {
      const msg = error instanceof Error ? (error.name === "AbortError" ? "Timeout" : error.message) : String(error);
      log(`  failed: ${msg}`);
      if (attempt === CONFIG.MAX_RETRIES) throw new Error(msg);
      await delay(5000 * attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("unreachable");
}

/** Fallback: sweep A..Z prefixes and merge the lists, drilling down on errors. */
async function fetchByPrefixSweep(): Promise<RegistrySnapshot> {
  const merged: Required<Pick<RegistrySnapshot, "cdrr" | "cpr_cdrrhr" | "fdafoodproducts">> = {
    cdrr: [],
    cpr_cdrrhr: [],
    fdafoodproducts: [],
  };
  const letters = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
  const queue = letters.map((l) => ({ query: l, depth: 1 }));
  const failed: string[] = [];

  while (queue.length > 0) {
    const item = queue.shift()!;
    try {
      const data = await fetchQuery(item.query, CONFIG.QUERY_TIMEOUT_MS);
      merged.cdrr.push(...(data.cdrr ?? []));
      merged.cpr_cdrrhr.push(...(data.cpr_cdrrhr ?? []));
      merged.fdafoodproducts.push(...(data.fdafoodproducts ?? []));
    } catch {
      if (item.depth < CONFIG.MAX_FALLBACK_DEPTH) {
        log(`  drilling down: ${item.query} -> ${item.query}A..${item.query}Z`);
        queue.unshift(...letters.map((l) => ({ query: item.query + l, depth: item.depth + 1 })));
      } else {
        failed.push(item.query);
      }
    }
    await delay(CONFIG.DELAY_MS);
  }

  if (failed.length > 0) {
    throw new Error(`Prefix sweep incomplete; failed queries: ${failed.join(", ")}`);
  }
  return merged;
}

// ============================================================================
// MAPPING
// ============================================================================

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value).trim();
  // Keep the CSV ASCII-only, as before, but translate the symbols that matter
  // clinically instead of turning them into "?".
  str = str
    .replace(/[\u00B5\u03BC]g/g, "mcg") // micro sign or Greek mu + g -> mcg
    .replace(/[\u00B5\u03BC]/g, "mc")
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u00B0/g, " deg ")
    .replace(/\u00AE/g, "(R)")
    .replace(/\u2122/g, "(TM)")
    .replace(/\u00B1/g, "+/-")
    .replace(/\u2265/g, ">=")
    .replace(/\u2264/g, "<=")
    .replace(/\u2026/g, "...")
    .replace(/\u00D7/g, "x")
    .replace(/[\u00A0\u2000-\u200B\u202F]/g, " ");
  if (/[^\x00-\x7F]/.test(str)) {
    str = str
      .normalize("NFKD")
      .replace(/[\u0300-\u036F]/g, "")
      .replace(/[^\x00-\x7F]/g, "?");
  }
  return str;
}

type Row = Record<keyof CDRRRecord, string>;

// ----------------------------------------------------------------------------
// Dosage strength / form split
// Since late 2026 the API returns one combined `dosage_strength_form` field
// ("500 mg Film-Coated Tablet"). The app shows strength and form separately,
// so split it again using the dosage forms already known from earlier data.
// ----------------------------------------------------------------------------

const DOSAGE_REFERENCE_FILES = ["Combined_All_CPR.csv", "ALL_DrugProducts.csv"];

type DosageReference = {
  forms: string[]; // lower-case, longest first
  previousSplit: Map<string, { strength: string; form: string }>;
};

function normalizeSpaces(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function loadDosageReference(): DosageReference {
  const formCounts = new Map<string, number>();
  const previousSplit = new Map<string, { strength: string; form: string }>();
  for (const file of DOSAGE_REFERENCE_FILES) {
    if (!existsSync(file)) continue;
    const rows: string[][] = parse(readFileSync(file, "utf-8"), {
      bom: true,
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
    });
    for (const row of rows.slice(1)) {
      if (row.length < 17) continue;
      const reg = (row[1] ?? "").trim();
      const strength = normalizeSpaces(row[4] ?? "");
      const form = normalizeSpaces(row[5] ?? "");
      if (form && !/^\d/.test(form)) formCounts.set(form.toLowerCase(), (formCounts.get(form.toLowerCase()) ?? 0) + 1);
      if (reg && (strength || form)) previousSplit.set(reg, { strength, form });
    }
  }
  const forms = [...formCounts.entries()]
    .filter(([, n]) => n >= 2)
    .map(([f]) => f)
    .sort((a, b) => b.length - a.length);
  log(`Loaded ${forms.length} known dosage forms and ${previousSplit.size} earlier splits`);
  return { forms, previousSplit };
}

let dosageReference: DosageReference | null = null;

export function splitDosage(
  reg: string,
  combined: string,
  ref: DosageReference
): { strength: string; form: string } {
  const s = normalizeSpaces(combined);
  if (!s) return { strength: "", form: "" };
  const lower = s.toLowerCase();
  for (const form of ref.forms) {
    if (!lower.endsWith(form)) continue;
    const before = lower.length - form.length;
    if (before > 0 && !/[\s)]/.test(lower[before - 1]!)) continue;
    return { strength: s.slice(0, before).trim(), form: s.slice(before).trim() };
  }
  // Unchanged product: reuse the earlier split if it describes the same text.
  const prev = ref.previousSplit.get(reg);
  if (prev && normalizeSpaces(`${prev.strength} ${prev.form}`).toLowerCase() === lower) return prev;
  return { strength: s, form: "" };
}

function mapCdrr(r: CDRRRecord & { dosage_strength_form?: string }): Row {
  const reg = cleanText(r.registration_number);
  let strength = cleanText(r.dosage_strength);
  let form = cleanText(r.dosage_form);
  if (!strength && !form && r.dosage_strength_form) {
    dosageReference ??= loadDosageReference();
    ({ strength, form } = splitDosage(reg, cleanText(r.dosage_strength_form), dosageReference));
  }
  return {
    registration_number: reg,
    generic_name: cleanText(r.generic_name),
    brand_name: cleanText(r.brand_name),
    dosage_strength: strength,
    dosage_form: form,
    classification: cleanText(r.classification),
    packaging: cleanText(r.packaging),
    manufacturer: cleanText(r.manufacturer),
    country_of_origin: cleanText(r.country_of_origin),
    trader: cleanText(r.trader),
    importer: cleanText(r.importer),
    distributor: cleanText(r.distributor),
    app_type: cleanText(r.app_type),
    issuance_date: cleanText(r.issuance_date),
    expiry_date: cleanText(r.expiry_date),
    pharmacologic_category: cleanText(r.pharmacologic_category),
  };
}

function mapDevice(r: CprCdrrhrRecord): Row {
  // e.g. "CMDR-2021-00053" -> "CMDR"
  const reg = cleanText(r.registration_number);
  return {
    registration_number: reg,
    generic_name: cleanText(r.product_name),
    brand_name: "",
    dosage_strength: "",
    dosage_form: "",
    classification: "Medical Device",
    packaging: "",
    manufacturer: cleanText(r.manufacturer),
    country_of_origin: cleanText(r.country_of_origin),
    trader: cleanText(r.trader || r.manufacturer),
    importer: cleanText(r.distributor),
    distributor: cleanText(r.distributor),
    app_type: reg.includes("-") ? reg.split("-")[0] ?? "" : "",
    issuance_date: cleanText(r.issuance_date),
    expiry_date: cleanText(r.expiry_date),
    pharmacologic_category: "Medical Device",
  };
}

/** Same rule as the earlier harvests: active, high-risk food products named as supplements. */
function isSupplement(f: FDAFoodProduct): boolean {
  return (
    f.IS_CANCELED !== "Y" &&
    f.TYPE_FOOD_PRODUCT_LABEL === "High Risk Food Product" &&
    (f.PRODUCT_NAME ?? "").toUpperCase().includes("SUPPLEMENT")
  );
}

function mapSupplement(f: FDAFoodProduct): Row {
  return {
    registration_number: cleanText(f.ACCOUNTCODE),
    generic_name: cleanText(f.PRODUCT_NAME),
    brand_name: cleanText(f.BRAND_NAME),
    dosage_strength: "",
    dosage_form: "",
    classification: "Supplement",
    packaging: "",
    manufacturer: cleanText(f.COMPANY_NAME),
    country_of_origin: "",
    trader: "",
    importer: "",
    distributor: "",
    app_type: cleanText(f.APPLICATION_TYPE_LABEL),
    issuance_date: "",
    expiry_date: cleanText(f.DATE_VALIDITY),
    pharmacologic_category: cleanText(f.TYPE_FOOD_PRODUCT_LABEL),
  };
}

/** Parses "09 March 2028", "2028-03-09", "March 9, 2028" and similar. Returns ms or NaN. */
export function parseRegistryDate(value: string): number {
  if (!value) return NaN;
  const t = Date.parse(value);
  return Number.isNaN(t) ? NaN : t;
}

// ============================================================================
// CSV
// ============================================================================

const CSV_HEADERS = [
  "Product Information",
  "Registration Number",
  "Generic Name",
  "Brand Name",
  "Dosage Strength",
  "Dosage Form",
  "Classification",
  "Packaging",
  "Pharmacologic Category",
  "Manufacturer",
  "Country of Origin",
  "Trader",
  "Importer",
  "Distributor",
  "Application Type",
  "Issuance Date",
  "Expiry Date",
];

function escapeCsvField(field: string): string {
  if (/[",\r\n]/.test(field)) return `"${field.replace(/"/g, '""')}"`;
  return field;
}

function rowToCsv(r: Row): string {
  return [
    "", // Product Information (PDF link) is not in the search API; merge keeps the master file's link
    r.registration_number,
    r.generic_name,
    r.brand_name,
    r.dosage_strength,
    r.dosage_form,
    r.classification,
    r.packaging,
    r.pharmacologic_category,
    r.manufacturer,
    r.country_of_origin,
    r.trader,
    r.importer,
    r.distributor,
    r.app_type,
    r.issuance_date,
    r.expiry_date,
  ]
    .map(escapeCsvField)
    .join(",");
}

// ============================================================================
// MAIN
// ============================================================================

function buildRows(data: RegistrySnapshot) {
  const byReg = new Map<string, Row>();
  const counts = { drugs: 0, devices: 0, supplements: 0, noRegNumber: 0, duplicates: 0 };

  const add = (row: Row, kind: "drugs" | "devices" | "supplements") => {
    const reg = row.registration_number;
    if (!reg || reg === "-") {
      counts.noRegNumber++;
      return;
    }
    counts[kind]++;
    const existing = byReg.get(reg);
    if (!existing) {
      byReg.set(reg, row);
      return;
    }
    counts.duplicates++;
    // Same registration listed twice (e.g. renewal): keep the later expiry.
    const a = parseRegistryDate(existing.expiry_date);
    const b = parseRegistryDate(row.expiry_date);
    if (!Number.isNaN(b) && (Number.isNaN(a) || b > a)) byReg.set(reg, row);
  };

  for (const r of data.cdrr ?? []) if (r) add(mapCdrr(r), "drugs");
  for (const r of data.cpr_cdrrhr ?? []) if (r) add(mapDevice(r), "devices");
  for (const f of data.fdafoodproducts ?? []) if (f && isSupplement(f)) add(mapSupplement(f), "supplements");

  const rows = [...byReg.values()].sort((x, y) => x.registration_number.localeCompare(y.registration_number));
  return { rows, counts };
}

async function runHarvester(snapshotPath?: string) {
  log("=".repeat(60));
  log("FDA Philippines registry harvest starting");

  let data: RegistrySnapshot;
  let source: string;

  if (snapshotPath) {
    log(`Reading saved download: ${snapshotPath}`);
    data = JSON.parse(readFileSync(snapshotPath, "utf-8"));
    source = `snapshot:${snapshotPath}`;
  } else {
    try {
      data = await fetchQuery(CONFIG.BULK_QUERY, CONFIG.BULK_TIMEOUT_MS);
      source = "bulk";
    } catch (error) {
      log(`Bulk download failed (${error instanceof Error ? error.message : error}); falling back to prefix sweep`);
      data = await fetchByPrefixSweep();
      source = "prefix-sweep";
    }
    mkdirSync(dirname(CONFIG.SNAPSHOT_FILE), { recursive: true });
    const keep = { cdrr: data.cdrr, cpr_cdrrhr: data.cpr_cdrrhr, fdafoodproducts: data.fdafoodproducts };
    writeFileSync(CONFIG.SNAPSHOT_FILE, JSON.stringify(keep));
    log(`Saved raw download to ${CONFIG.SNAPSHOT_FILE}`);
  }

  const { rows, counts } = buildRows(data);

  // Sanity guard: a truncated download must never replace a good CSV.
  // Each group must be present at a plausible size (Dec 2026: ~39.8k drugs,
  // ~16.7k devices, ~8.5k supplements), so a partial response cannot silently
  // drop a whole group.
  const minimums = { drugs: 25000, devices: 8000, supplements: 4000 } as const;
  for (const [kind, min] of Object.entries(minimums) as [keyof typeof minimums, number][]) {
    if (counts[kind] < min) {
      throw new Error(`Only ${counts[kind]} ${kind} found (expected at least ${min}); refusing to overwrite ${CONFIG.CSV_FILE}`);
    }
  }

  const tmp = `${CONFIG.CSV_FILE}.tmp`;
  writeFileSync(tmp, "\uFEFF" + CSV_HEADERS.join(",") + "\n" + rows.map(rowToCsv).join("\n") + "\n");
  renameSync(tmp, CONFIG.CSV_FILE);

  const summary = {
    harvestedAt: new Date().toISOString(),
    source,
    query: source === "bulk" ? CONFIG.BULK_QUERY : null,
    apiCounts: {
      cdrr: data.cdrr?.length ?? 0,
      cpr_cdrrhr: data.cpr_cdrrhr?.length ?? 0,
      fdafoodproducts: data.fdafoodproducts?.length ?? 0,
    },
    kept: counts,
    uniqueRegistrations: rows.length,
    csvFile: CONFIG.CSV_FILE,
  };
  writeFileSync(CONFIG.SUMMARY_FILE, JSON.stringify(summary, null, 2) + "\n");

  log(`Kept ${counts.drugs} drug, ${counts.devices} device, ${counts.supplements} supplement entries`);
  log(`Duplicates collapsed: ${counts.duplicates}; skipped without registration number: ${counts.noRegNumber}`);
  log(`Wrote ${rows.length} unique registrations to ${CONFIG.CSV_FILE}`);
  log("Next: npm run merge-csv, then npm run generate-fhir-terminology");
  log("=".repeat(60));
}

function showStatus() {
  if (!existsSync(CONFIG.SUMMARY_FILE)) {
    console.log("No harvest summary found. Run: bun run fda_harvester.ts start");
    return;
  }
  console.log(readFileSync(CONFIG.SUMMARY_FILE, "utf-8"));
}

function printUsage() {
  console.log(`
FDA Philippines Drug Product Harvester

Usage:
  bun run fda_harvester.ts start                     Download the registry and build the CSV
  bun run fda_harvester.ts start --from-snapshot F   Rebuild the CSV from a saved raw download
  bun run fda_harvester.ts status                    Show the last harvest summary
`);
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0]?.toLowerCase();
  const snapIdx = args.indexOf("--from-snapshot");
  const snapshotPath = snapIdx >= 0 ? args[snapIdx + 1] : undefined;
  if (snapIdx >= 0 && !snapshotPath) {
    console.error("--from-snapshot needs a file path");
    process.exit(1);
  }

  switch (command) {
    case "start":
      await runHarvester(snapshotPath);
      break;
    case "status":
      showStatus();
      break;
    default:
      printUsage();
  }
}

if (import.meta.main) {
  main().catch((error) => {
    log(`Fatal error: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
}
