# Prescription shorthand

The app spells out shorthand in directions, such as "1 tab bid pc". Everything it needs is in the app. The files here are the source.
`npm run data` packs them.

**A meaning is only written when the sentence shows it clearly.** Otherwise the app asks, or leaves the text as typed.
A wrong meaning can change a dose, a side of the body or how often a medicine is taken, so an extra question is always better.

| File | What it is |
|---|---|
| `shorthand.tsv` | Our own list, with a status for each entry |
| `senses.tsv` | Shorthand with several meanings, and the kind of each |
| `forms.json`, `fits.tsv` | Kinds of dosage form, and our own list of what goes with which |
| `context-answers.tsv` | What goes with which form where our own list says nothing: each question, answer and date |
| `combinations.tsv` | 7,152 joined directions, such as "q4-6h", made by `build-combinations.mts`. A test reads all of them |
| `abbreviations.tsv.gz` | 78,486 abbreviations with 248,831 meanings from two published lists, only to look up |
| `questions.json`, `controls.json`, `answers.tsv.gz` | The questions asked once about each of them, planted known answers, and the log |
| `ranked.tsv.gz` | The order of the meanings: every answer, the rule and the outcome, made by `rank-abbreviations.mts` |

| Status | What the app does |
|---|---|
| ready | Writes it in full. Short ones that are also something else, such as ER, only among other directions |
| ask | The sentence and the medicine decide, or the app asks |
| review | Leaves it as typed until a clinician confirms the meaning |
| rule | A pattern with a number (`_`), such as `x 7/7`, read by `src/sig/rules.ts` |
| never | Leaves it as typed: it is also an ordinary word or sign |

"hs" is "at bedtime". The combination rules also read a few entries that are marked review, such as "od am", because each of their
parts is ready.

`src/sig/senses.ts` holds the reasons for and against each meaning: the words beside it, what the sentence already says, and the form.
The made-up sentences in `tests/data/sig-*.tsv` test them.

## Sources of the abbreviations

`used` says where a meaning was seen: `n` clinicians' notes, `m` medical literature, `l` the NLM lexicon, `p` a pathology list.
Being in this list does not make a meaning safe to write into a prescription.

- SPECIALIST Lexicon, 2026 release, table LRABR, of the SPECIALIST NLP Tools, National Library of Medicine, a product of the United
  States Government. Changed: rows merged, meanings that differ only in capitals, hyphens or a plural joined, columns reduced.
  Its terms are in `NLM-TERMS.txt`.
- Medical Abbreviation and Acronym Meta-Inventory 1.0.0, Columbia University, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Changed in the same way. Its Wikipedia rows (share-alike) and its older NLM rows are left out.

Rebuild: put `LRABR` and `meta.csv` (addresses and checksums in `sources.json`) in a folder, then `node build-abbreviations.mts <folder>`,
`node build-combinations.mts` and `node rank-abbreviations.mts`. The files come out identical, and nothing is asked again.

## SNOMED CT

None of its content is here or in the app. `scripts/extract-snomed.mts` can read the few relationships that would help, for someone
who holds a licence. What it writes stays in `snomed-local/`, which git ignores. A test fails if any of it is ever tracked.
