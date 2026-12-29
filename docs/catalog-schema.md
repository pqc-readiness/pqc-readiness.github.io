# Catalog schema

Each file describes one service. It must be in `catalog/<provider>/` and be named after its `service.id`. The full definition is [service.schema.json](../schema/service.schema.json). Unknown fields are rejected.

| Section | Contents |
|---|---|
| `schema_version` | `"2.0"` |
| `service` | ID, name, provider, category, resource types and a summary. `provider` is `aws`, `azure`, `cloudflare` or `google-cloud`. |
| `capabilities` | What is documented, one entry per capability |
| `configuration` | Whether the customer must or can act, plus policies and prerequisites |
| `evidence` | Official pages, referenced by ID |
| `verification` | Overall evidence status, date, method and `reviewed_by`: the GitHub username of the person who last checked the record, or `null` |
| `notes` | Anything else a reader should know |

## Capabilities

Each service has exactly one capability with `pqc_relevance: hybrid_pqc`, even when nothing is confirmed. That makes every unknown explicit.

| Field | Meaning |
|---|---|
| `type` | `key_exchange`, `digital_signature`, `transport_security`, `symmetric_encryption`, `key_wrapping`, `key_encapsulation` or `certificate_management` |
| `status` | See below |
| `status_basis` | Why this status was chosen, shown to readers |
| `pqc_relevance` | `hybrid_pqc`, `quantum_resistant` (such as AES-256), `prerequisite` (such as TLS 1.3) or `none` |
| `evidence_status` | See below |
| `evidence_refs` | IDs from `evidence`. At least one is required. |
| `algorithms` | Name and class: `hybrid_pqc`, `pqc`, `classical` or `symmetric` |
| `connection_scope` | `supported`, `not_covered` and `not_verified` connections, each with a detail |
| `requirements` | Conditions for it to work |
| `fallback` | What happens when it cannot be negotiated |
| `limitations` | Known limits |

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

- Use the name in the documentation, such as `X25519MLKEM768`.
- IKEv2 runs the classical and post-quantum exchanges separately. Name both, joined with a plus sign: `DH group 20 + ML-KEM-768`.
- ML-KEM on its own is `pqc`, not `hybrid_pqc`.

## Evidence types

`documentation`, `announcement` or `blog`. The allowed sites for each provider are listed in `OFFICIAL_SOURCES` in `scripts/catalog_lib.py`.

## Dates

- `published_date`: the date shown on the page, or `null`. Never estimate it.
- `last_checked`: the day someone last read the page
- `last_verified`: the day the record was last reviewed against its pages. It cannot be later than the newest `last_checked`.

## Rules beyond the schema

Validation also rejects:

- duplicate service, capability or evidence IDs, and duplicate YAML keys
- evidence that is missing, unused, or outside the official sources of the record's own provider
- community pages, such as Microsoft Q&A
- a claim without evidence that supports it, or a covered connection on an unconfirmed capability
- a capability that names no connection, or lists one twice
- an algorithm whose class does not fit its name, such as AES as `hybrid_pqc`
- a hybrid algorithm on a capability not marked `hybrid_pqc`
- future dates, placeholder text and possible confidentiality markings
