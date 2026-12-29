# The public terminology service

Rx Builder offers its cleaned list of medicines, vaccines and devices to other health apps, as a read-only FHIR R4 terminology service:

    https://rxbuilder.vercel.app/fhir

It needs no sign-in. It has public product data only: never send anything about a patient. What is asked is not written down by the service.

## What there is

| | Address (canonical) | What for |
|---|---|---|
| Code system | `https://thomasreyes.vercel.app/ph-fda` | Products by FDA registration number. The name is only an identifier, the content is at the address above |
| Code system | `https://rxbuilder.vercel.app/fhir/CodeSystem/ph-generic` | Generic names, one code for every way of writing one |
| Value set | `…/fhir/ValueSet/ph-medicines` | `Medication.code`, `medicationCodeableConcept` |
| Value set | `…/fhir/ValueSet/ph-vaccines` | `Immunization.vaccineCode` |
| Value set | `…/fhir/ValueSet/ph-devices` | `DeviceRequest.code`, `Device.type` |
| Value set | `…/fhir/ValueSet/ph-generics` | Prescribing without a brand |
| Value set | `…/fhir/ValueSet/ph-animal-products` | Kept apart from what is for people |
| Map | `…/fhir/ConceptMap/ph-fda-to-rxnorm`, `ph-generic-to-rxnorm` | To RxNorm ingredients |
| Map | `…/fhir/ConceptMap/ph-fda-to-cvx` | Vaccines to CVX |

## Questions

    GET /fhir/metadata                       what it can do; ?mode=terminology for the details
    GET /fhir/ValueSet/ph-medicines/$expand?filter=amox 500&count=20
    GET /fhir/CodeSystem/$lookup?system=https://thomasreyes.vercel.app/ph-fda&code=DR-XY48277
    GET /fhir/CodeSystem/$validate-code?url=https://thomasreyes.vercel.app/ph-fda&code=DR-XY48277
    GET /fhir/ValueSet/ph-vaccines/$validate-code?system=…&code=…
    GET /fhir/ConceptMap/$translate?system=https://thomasreyes.vercel.app/ph-fda&code=DR-XY48277
    GET /fhir/CodeSystem/$subsumes?system=…/ph-generic&codeA=epoetin&codeB=epoetin-alfa

Each may be sent with POST and a `Parameters` resource too, and up to 100 together as a `batch`. A value set may be sent in, for example all products with amoxicillin (RxNorm 723) that have no brand:

```json
{ "resourceType": "Parameters", "parameter": [{ "name": "valueSet", "resource": { "resourceType": "ValueSet", "status": "draft", "compose": { "include": [{
  "system": "https://thomasreyes.vercel.app/ph-fda",
  "filter": [{ "property": "ingredient", "op": "=", "value": "723" }, { "property": "brandName", "op": "exists", "value": "false" }]
}] } } }] }
```

An answer has at most 1000 codes. Without `count`, a larger one is refused as `too-costly`, as the specification has it.

## The whole list

`https://rxbuilder.vercel.app/fhir/files/latest.json` lists both FDA code systems and all three ConceptMaps as versioned downloads, with their size and SHA-256. It also records the RxNorm and CVX source downloads. The file of a version never changes. An app that asks a lot should keep its own copy and look at `latest.json` for a new version. The `.json` addresses are sent packed (`Content-Encoding: gzip`), which browsers and most libraries undo by themselves: with curl, add `--compressed`.

## Standard codes and FDA identity

Use the FDA code system and registration number to identify the product. The `ingredient` property supplies versioned RxNorm ingredient codes where the names can be resolved. The `vaccine` property supplies a versioned CVX code for the vaccine type. The FDA ConceptMaps describe these as broader mappings. An RxNorm ingredient does not carry a product's strength, form, or brand. A broad CVX code can describe an unspecified vaccine formulation. Keep the registration code when saving either kind of tag.

The terminology build reads two local indexes. `rxnorm-release.json` uses exact names and base-ingredient relationships from NLM's [Current Prescribable Content](https://www.nlm.nih.gov/research/umls/rxnorm/docs/rxnormfiles.html). The existing RxNav cache supplies aliases and additional ingredients. Reviewed overrides still apply. An unresolved ingredient keeps its local generic code. `cvx.json` supplies official code labels and status from the [CDC CVX flat file](https://www2.cdc.gov/vaccines/iis/iisstandards/vaccines.asp?rpt=cvx); its snapshot version is the newest update date in that file. CVX status describes the CDC code, while registration status comes from the Philippine FDA.

## What was cleaned

- Names, strengths and forms are changed only where that is certain. The text of the FDA is then in the property of the same name with `fda` in front, and `note` says what is special.
- `corrections.tsv` has the corrections by hand, with the reason. Where a line break had taken the place of the sign between two ingredients, it is put back if the strength has an amount for each and each is known.
- A strength is a number with a UCUM unit only for one ingredient with one amount. Otherwise it is text.
- `same-generic.tsv` has the misspelt and second names that get the code of the usual one.
- Expired registrations, and products that left the list (`retired.tsv`, as the FDA had them), stay with their names and ingredients and are `inactive`.
- What is for export only has that `note` and is not in the value sets for prescribing.
- `ingredient` has the RxNorm code only where the National Library of Medicine itself knows the name, and otherwise the code of the generic here. `rxnorm-by-hand.tsv` has the names set by hand, and those where its answer would be a different substance. `shorthand.tsv` adds names such as EPO.

## A new list, or another way of cleaning

1. After a new FDA list, put the rows that left it into `retired.tsv`. Existing caches are used automatically. Use `node scripts/fetch-rxnorm.mts` when reviewing names that the bulk release cannot match.
2. To refresh the standard vocabularies, save the dated NLM Current Prescribable Content ZIP and CDC CVX flat file in a local folder such as `terminology/.cache/`. Copy the MD5 checksum from the NLM release page. From `expo-app`, run `node scripts/cache-terminologies.mts <rxnorm-zip> <nlm-md5> <cvx-file>`. Review the generated index changes and the resulting FDA mappings, including overrides that need review if a target left the release.
3. After another change of the data, put generic codes that are gone into `retired-generics.tsv` and raise `REVISION` in `src/terminology/build.ts`.
4. `node scripts/build-terminology.mts` stops and says what to put into `published.json`. The same version can never have two contents.

It is closed, without touching the app, by setting `TERMINOLOGY_OFF` on the host and publishing again.
