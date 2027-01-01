# Changing what was already sent to a health record

Design, not built. Standards only: SMART App Launch 2.2 and FHIR R4. No behaviour depends on which record system it is.

## Shape

```mermaid
flowchart TD
    subgraph T1["Triggers and facts"]
        Launch([Launch from a chart, context optional])
        Open([Clinician opens Orders in the record])
        Discover[(SMART configuration, granted scopes, CapabilityStatement)]
    end
    subgraph T2["Decision point"]
        Decide{{What may be done to this item}}
        Current[(Current copy and version in the record)]
    end
    subgraph T3["Options"]
        Change[Change: new order that replaces the old]
        Stop[Stop or cancel one medicine or test]
        Note[New note document that replaces the old]
        Date[Move the follow-up date]
    end
    subgraph T4["Outcomes and feedback"]
        Review[Before and after, then send]
        Result[Done, refused, changed meanwhile, or unknown]
    end
    Launch --> Decide
    Open --> Decide
    Decide <-.-> Discover
    Decide <-.-> Current
    Decide --> Change & Stop & Note & Date
    Change & Stop & Note & Date --> Review
    Review --> Result
    Result <-.->|read again| Current
```

## What decides whether an action is offered

All of these, per resource type:

1. The CapabilityStatement lists the interaction (`read`, `search-type`, `create`, `update` or `patch`; `transaction`; `versioning` of `versioned` or `versioned-update`).
2. The token grants it (`r`, `s`, `c`, `u`; `read`/`write` with SMART v1). `d` is never asked for. Nothing is ever deleted.
3. The item's state allows it (for example, an active order).
4. The server accepts it. A CapabilityStatement says nothing about a particular user or order, so a refusal is shown with the server's words.

Ask for `.cs` and `.ru` as two separate scopes, so that a server which only knows `.cs` still grants it.

## Finding what was sent

- With `fhirContext` (optional launch context): take relative references, or typed identifiers searched with `patient` and `identifier`. Only on the launch's own server.
- Without it: search `MedicationRequest`, `ServiceRequest`, `DocumentReference` by `patient`, follow `next` links on the same origin to the end, and keep what carries a Rx Builder group identifier (`groupIdentifier`, `requisition`, `context.related`). If a server drops those, show all of the patient's orders, marked as such, and let the clinician pick.
- Every item's `subject` must be the token's patient. `priorPrescription` / `replaces` stand on the newer order and point back. To get from a replaced order to the current one, look among the patient's orders for those that point to it, and on from there. If more than one current order does, the clinician picks.
- A version-aware correction of the same resource keeps its identity. A reissue is a new resource with a new identifier.

## The actions

| Action | Written as | Old item becomes |
|---|---|---|
| Change a medicine | New `MedicationRequest`, `priorPrescription` = old, new line identifier, same group | `stopped` or `cancelled` |
| Remove one medicine | Status change on that order only, `statusReason` | Clinician picks: `cancelled` (never started), `stopped` (stop taking), `entered-in-error` (mistake) |
| Change a lab test | New `ServiceRequest`, `replaces` = old | `revoked` |
| Remove a lab test | Status change | `revoked` or `entered-in-error` |
| Correct notes (where supported) | New `DocumentReference`, `relatesTo` `replaces` old, new `masterIdentifier` | `superseded` |
| Move follow-up date | Version-aware update of whatever holds the date | (same resource, earlier version kept by the server) |

A resource keeps its type. Before offering a date change, look at what the record holds for the follow-up. Usually that is the `ServiceRequest`. A `Task` or `Appointment` based on it is edited only where the server shows its date fields and grants a version-aware update. A booked `Appointment` belongs to the scheduler and is shown, not edited.

## Writing safely

- Read each target again right before the review screen. Send its `meta.versionId` as `If-Match`. On 412, read again and show what changed. No versioning: no changes to existing items.
- Update with `PUT` of the resource as read, changing only the needed elements, so that what the record added stays. `PATCH` only where `PUT` is not offered.
- A replacement goes as one `transaction` with `ifMatch` and `ifNoneExist`. Without transaction support, the combined replace is switched off: a partial write could leave the patient with no active order, or with two. Stopping or cancelling stays available as its own explicit action.
- No update permission or interaction, or no transaction: nothing is sent as a replacement. The clinician may send it as an additional order, after being told the old one stays active.
- Unknown outcome: read the record before sending again.
- Rx Builder cannot tell whether a medicine was already dispensed. The review screen says so.

## Gaps

In Rx Builder today:

- Changes an order in one way only: removing it from the current ones (`cancelled` or `revoked`), where the server names `.ru` and lists `update`. It has no other stop, and no replacement of the standard kind.
- Replacing relies on one server's tags and on a conditional create that replaces, which is not standard FHIR.
- Lists current orders by standard search, up to 20 pages. Notes and follow-up are written once.
- Keeps the same identifier across a replacement; standard replacement needs a new one per version.
- Does not read `fhirContext`.

In VitalScribe today (origin/main):

- SMART offers only `search-type` on `MedicationRequest` and `ServiceRequest`, and `batch`. No `read`, `create` (not declared), `update`, `transaction`, versioning or `ETag`.
- Grants only `patient/MedicationRequest.cs` and `patient/ServiceRequest.cs`.
- No `DocumentReference` through SMART, so sent notes are not there to correct.
- Would also need to allow `PUT` and `If-Match` from Rx Builder's origin.

### What VitalScribe needs for the standard path

- **Read:** `read` and `search-type` on the order types, declared in the CapabilityStatement, with `.rs` granted.
- **Change:** `create` and `update`, with `patient/<type>.ru` granted beside `.cs`.
- **Transaction:** `transaction`, atomic, with `ifMatch` and `ifNoneExist` in entries.
- **Versions:** `versioned-update`, `meta.versionId` and `ETag`, 412 on a stale `If-Match`.
- **Notes:** SMART `DocumentReference` create, read, search and update, with `relatesTo` and `superseded`.
- **Cross-origin:** allow `PUT` and `If-Match`, expose `ETag`, for Rx Builder's origin.

The present conditional POST stays beside this for older copies of the app, as its own path. The standard edit path does not use it.

So against VitalScribe as it is, only the current replace works. Other record systems differ, and many may be create-only: the app then says what it cannot do.

## Order of work

1. Finding: full paging, standard picker, `fhirContext`.
2. Change and remove medicines and tests.
3. Notes and follow-up.

Each is tested with made-up data against a general FHIR server that supports versioned updates and transactions, and against one that is create-only. The present VitalScribe behaviour stays during the move to the standard one.
