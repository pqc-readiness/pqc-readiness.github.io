# Catalog schema

Each file describes one service. It must be in `catalog/<provider>/` and be named after its `service.id`. The full definition is [service.schema.json](../schema/service.schema.json). Unknown fields are rejected.

| Section | Contents |
|---|---|
| `schema_version` | `"2.2"`. Files with `"2.1"` stay valid. |
| `service` | ID, name, optional `aliases` used by search, provider, category, resource types and a summary. `provider` is an ID from `PROVIDERS` in `scripts/catalog_lib.py`. |
| `capabilities` | What is documented, one entry per capability |
| `configuration` | Whether the customer must or can act, plus policies and prerequisites |
| `evidence` | Official pages, referenced by ID |
| `verification` | Overall evidence status, date and method, plus `reviewed_by` and `reviewed_on`: who last checked the record and when, or `null` for both |
| `notes` | Anything else a reader should know |

## Capabilities

Each service has exactly one capability with `pqc_relevance: hybrid_pqc`, even when nothing is confirmed. That makes every unknown explicit.

| Field | Meaning |
|---|---|
| `type` | `key_exchange`, `digital_signature`, `transport_security`, `symmetric_encryption`, `key_wrapping`, `key_encapsulation` or `certificate_management` |
| `status` | See below |
| `protocol` | One of the names listed in the schema, or `null`. Add a protocol to the schema when a record needs it. |
| `provider_statement` | What the provider's pages say, in your own words, with the evidence IDs behind it. No interpretation. Required for the hybrid capability. |
| `status_basis` | Our reasoning: why this status follows from those pages |
| `pqc_relevance` | `hybrid_pqc`, `quantum_resistant` (such as AES-256), `prerequisite` (such as TLS 1.3) or `none` |
| `evidence_status` | See below |
| `evidence_refs` | IDs from `evidence`. At least one is required. |
| `algorithms` | Name and class: `hybrid_pqc`, `pqc`, `classical` or `symmetric` |
| `connection_scope` | `supported`, `not_covered` and `not_verified` connections, each with a detail |
| `applies_to` | Optional. The product versions and platforms it applies to. See below. |
| `requirements` | Conditions for it to work |
| `fallback` | What happens when it cannot be negotiated |
| `limitations` | Known limits |

### Versions and platforms

Use `applies_to` when support depends on what the customer runs, such as a firewall's software version. Cloud services rarely need it.

```yaml
applies_to:
  minimum_versions:
    - product: PAN-OS
      version: "11.2"
  platforms:
    - VM-Series
  evidence_refs:
    - post-quantum-support
```

| Field | Meaning |
|---|---|
| `minimum_versions` | The first version of each product that has the capability. One entry per product. Quote the number, or YAML turns 11.10 into 11.1. |
| `platforms` | Hardware models or editions, named as the pages name them |
| `evidence_refs` | The pages that state them. Required, and each must also be in the `evidence_refs` of the capability. |

- Give at least one of `minimum_versions` and `platforms`. Leave out what the pages do not state, and the site says "Not stated in the reviewed pages". It never means all versions or all platforms.
- Each capability has its own `applies_to`, because one product often adds capabilities in different versions.
- If pages disagree about a version, say so in `limitations`.
- A license or an upper version limit has no field yet. Put it in `requirements`.

### Status

| Value | Use when |
|---|---|
| `generally_available` | Documented as available, with no preview label |
| `public_preview` | Documented as a public preview |
| `phased_rollout` | Documented as rolling out |
| `planned` | Publicly announced by the provider, not yet available |
| `not_publicly_confirmed` | No public page confirms it. This does not mean unsupported. |
| `documented_unsupported` | The provider's own page says it is not currently supported. Never use it because a page is silent. |
| `deprecated` | Documented as deprecated |
| `private_preview` | Never. The value exists so that validation can reject it with a clear message. |

### Evidence status

| Value | Use when |
|---|---|
| `confirmed` | Official pages state it clearly |
| `partially_confirmed` | Official pages support only part of the claim |
| `conflicting_evidence` | Official pages disagree |
| `insufficient_for_confirmation` | The pages do not confirm it. Use with `not_publicly_confirmed`. |

**Conflicting evidence** and **Incomplete evidence** are not values you set. The dashboard shows them when a claim is only partially confirmed or its sources conflict.

## Algorithm names

The schema lists every allowed name, so a typing mistake cannot become a new algorithm. Add a name there when a page uses a new one.

- Use the name in the documentation, such as `X25519MLKEM768`.
- IKEv2 runs the classical and post-quantum exchanges separately. Name both, joined with a plus sign: `DH group 20 + ML-KEM-768`.
- ML-KEM on its own is `pqc`, not `hybrid_pqc`.

## Evidence types

`documentation`, `announcement` or `blog`. The allowed sites for each provider are listed in `OFFICIAL_SOURCES` in `scripts/catalog_lib.py`.

## Dates

- `published_date`: the date shown on the page, or `null`. Never estimate it.
- `last_checked`: the day someone last read the page
- `last_verified`: the day the record was last compared with its pages, by a person or with AI assistance. It cannot be later than the newest `last_checked`.
- `reviewed_on`: the day the person in `reviewed_by` checked the record. Set both or neither.

The site shows "Documentation checked" with the **oldest** `last_checked` among the pages behind the hybrid claim, because one stale page makes the claim stale. It is marked due after more than 90 days. Human review is shown separately and never inferred from a date.

## Rules beyond the schema

Validation also rejects:

- duplicate service, capability or evidence IDs, and duplicate YAML keys
- evidence that is missing, unused, or outside the official sources of the record's own provider
- community pages, such as Microsoft Q&A
- a claim without evidence that supports it, or a covered connection on an unconfirmed capability
- a capability that names no connection, or lists one twice
- an algorithm whose class does not fit its name, such as AES as `hybrid_pqc`
- a hybrid algorithm on a capability not marked `hybrid_pqc`
- the same page cited twice
- available key exchange or transport security that covers no connection
- a reviewer without a date, a date without a reviewer, or a reviewer while `method` still says review is pending
- `applies_to` in a 2.1 file, on an unconfirmed or unsupported capability, or with two minimum versions for one product
- future dates, placeholder text and possible confidentiality markings

## Versions

`schema_version` describes the YAML files and `format_version` the published `catalog.json`. A minor version only adds optional information, so anything that reads 2.1 can read 2.2. A major version may remove or rename fields. New files use the current version. Validation also accepts 2.1, because 2.2 only adds an optional field, and rejects any other.

| Version | Change |
|---|---|
| 2.2 | Added the optional `applies_to` to capabilities. The CSV export gained `minimum_versions` and `platforms` as its last columns. No existing value changed. |
| 2.1 | Added `aliases`, `provider_statement` and `reviewed_on`, and fixed lists of protocols and algorithms. `catalog.json` gained `derived.evidence_checked`, `derived.review_state` and `summary.pending_human_review`, `last_checked` and `oldest_checked`. No existing value changed. |
| 2.0 | Added `provider`, for more than one cloud |
| 1.0 | First version, Azure only |

To move a 2.1 file to 2.2, change `schema_version`. Nothing else is needed.

To move a 2.0 file to 2.1: change `schema_version`, add `reviewed_on: null` under `verification`, and write a `provider_statement` for the hybrid capability.
