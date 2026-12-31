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
- Every item's `subject` must be the token's patient. A referenced order that was replaced is followed through `priorPrescription` / `replaces` to the current one.

## The actions

| Action | Written as | Old item becomes |
|---|---|---|
| Change a medicine | New `MedicationRequest`, `priorPrescription` = old, new line identifier, same group | `stopped` or `cancelled` |
| Remove one medicine | Status change on that order only, `statusReason` | Clinician picks: `cancelled` (never started), `stopped` (stop taking), `entered-in-error` (mistake) |
| Change a lab test | New `ServiceRequest`, `replaces` = old | `revoked` |
| Remove a lab test | Status change | `revoked` or `entered-in-error` |
| Correct notes | New `DocumentReference`, `relatesTo` `replaces` old, new `masterIdentifier` | `superseded` |
| Move follow-up date | Version-aware update of the same `ServiceRequest` | (same resource, earlier version kept by the server) |

A resource keeps its type. A follow-up that the record turned into an `Appointment` or `Task` is shown and not edited.

## Writing safely

- Read each target again right before the review screen. Send its `meta.versionId` as `If-Match`. On 412, read again and show what changed. No versioning: no changes to existing items.
- Update with `PUT` of the resource as read, changing only the needed elements, so that what the record added stays. `PATCH` only where `PUT` is not offered.
- Several resources go as one `transaction` with `ifMatch` and `ifNoneExist`. Without transaction support: stop the old order first, then create the new one, and say plainly if only the first step happened. Two active copies of a medicine are worse than a short gap.
- No update permission or interaction: the old order cannot be retired, so nothing is sent as a replacement. The clinician may send it as an additional order, after being told the old one stays active.
- Unknown outcome: read the record before sending again.
- Rx Builder cannot tell whether a medicine was already dispensed. The review screen says so.

## Gaps

In Rx Builder today:

- Asks only for create and search; does not read the CapabilityStatement for orders.
- Replacing relies on one server's tags and on a conditional create that replaces, which is not standard FHIR.
- Lists one page, and only where a server tag allows it.
- Cannot stop or cancel; notes and follow-up are written once.
- Keeps the same identifier across a replacement; standard replacement needs a new one per version.
- Does not read `fhirContext`.

In VitalScribe today (origin/main):

- SMART offers only `search-type` on `MedicationRequest` and `ServiceRequest`, and `batch`. No `read`, `create` (not declared), `update`, `transaction`, versioning or `ETag`.
- Grants only `patient/MedicationRequest.cs` and `patient/ServiceRequest.cs`.
- No `DocumentReference` through SMART, so sent notes are not there to correct.
- Would also need to allow `PUT` and `If-Match` from Rx Builder's origin.

So against VitalScribe as it is, only the current replace works. Other record systems differ, and many may be create-only: the app then says what it cannot do.

## Order of work

1. Finding: full paging, standard picker, `fhirContext`.
2. Change and remove medicines and tests.
3. Notes and follow-up.

Each is tested with made-up data against a general FHIR server that supports versioned updates and transactions, and against one that is create-only. The present VitalScribe behaviour stays until VitalScribe offers the standard one.
