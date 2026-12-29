# PQC Readiness Toolkit

An evidence-based catalog of which cloud connections have publicly documented post-quantum cryptography (PQC) support. Every claim links to the provider's own page. It covers 35 services from Akamai, AWS, Cloudflare, Fastly, Google Cloud, IBM Cloud, Microsoft Azure, Oracle Cloud and Palo Alto Networks.

> This is an independent open-source project. It is not affiliated with, endorsed, certified or supported by any provider listed here.
>
> **No record has been reviewed by a person yet.** All were prepared with AI assistance from the cited pages.

![Overview page with the number of covered, not covered and unconfirmed connections for each provider](docs/images/overview.jpg)

[How to read a status](#how-to-read-a-status) | [Use the data](#use-the-data) | [Run it locally](#run-it-locally) | [Contribute](#contribute) | [Limitations](#limitations)

## Why it exists

"Does my cloud support PQC?" has no single answer. Support differs by service, and by connection within a service. Azure Front Door documents hybrid key exchange between clients and its edge, for example, but the connection from Front Door to your origin is separate.

The catalog is for cloud architects, security engineers and anyone planning a PQC migration. It says what each provider documents, which connections that covers, what you need to configure, and what is still unconfirmed.

| Service catalog | Service details |
|---|---|
| ![Service catalog with search and filters](docs/images/services.jpg) | ![Azure Front Door details with connection scope](docs/images/service-detail.jpg) |

## How to read a status

The main status is about **hybrid key exchange** only. It says nothing about post-quantum certificates or signatures.

| Status | Meaning |
|---|---|
| Generally Available, Public Preview | The provider documents it. If the wording is this project's, the record says so. |
| Not Publicly Confirmed | No public page from the provider that we read settles it. **It does not mean unsupported.** |
| Documented as Unsupported | The provider says it is not supported. |

A record can also carry **Conflicting evidence** or **Incomplete evidence** when the provider's pages disagree or leave a gap. The [schema](docs/catalog-schema.md) lists the less common statuses.

A status never covers a whole service. Each connection is listed as covered, not covered or not publicly confirmed.

There are three levels, and one never proves the next:

1. **Documented:** the provider says a service can do it. This is all the catalog covers.
2. **Configured:** your resource is set up to do it.
3. **Observed:** a real connection negotiated it.

We do not score or rank providers. Each has a different number of records, so the counts are not comparable.

## An example record

Shortened from [azure-front-door.yaml](catalog/azure/azure-front-door.yaml):

```yaml
- id: hybrid-pqc-key-exchange
  type: key_exchange
  protocol: TLS
  protocol_version: "1.3"
  status: generally_available
  status_basis: >-                     # How this project classified it
    Microsoft states that hybrid key exchange is on by default [...]
  evidence_refs: [afd-key-exchange-policy, saf-tls-1-3]
  algorithms:
    - { name: X25519MLKEM768, class: hybrid_pqc }
  connection_scope:
    supported:
      - connection: client_to_edge
    not_covered:
      - connection: edge_to_origin     # A separate connection
```

[docs/catalog-schema.md](docs/catalog-schema.md) explains every field.

## Use the data

- **CSV or JSON:** filter the Services page, then download the results.
- **Everything:** `python scripts/build_catalog.py` writes `dashboard/public/catalog.json`.
- **Source:** the YAML files in [catalog/](catalog/).

Keep the source links and check dates when you reuse a record. Readers need them to judge it.

## How it works

```mermaid
flowchart LR
  yaml["catalog/*.yaml"] --> validate["Validate"] --> json["catalog.json"] --> site["Dashboard"]
  git["Git history"] --> history["history.json"] --> site
  feeds["News feeds"] --> news["news.json"] --> site
  yaml -. "source links" .-> monitor["Weekly page check"] --> issue["GitHub issue"] --> person["A person reviews"]
  person -- "pull request" --> yaml
```

People edit YAML. Scripts validate it and generate the files that the static dashboard reads. The weekly check opens issues but never changes a record. News is kept separate and never affects a status. See [docs/architecture.md](docs/architecture.md).

## Run it locally

You need Python 3.12 or later and Node.js 22.12 or later.

```bash
python -m venv --clear .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python scripts/build_catalog.py

cd dashboard
npm ci
npm run dev
```

Open the address that Vite prints. [docs/development.md](docs/development.md) covers tests, documentation checks, news, deployment and the optional [endpoint test](docs/development.md#test-a-real-endpoint). That test shows one connection from your computer and never changes a record.

## Contribute

The most useful thing you can do is **review one record against its cited pages**. Use **Review this record** on its page. You can also report a documentation gap or a mistake with an issue form.

- Every claim cites a public page from the provider itself.
- TLS 1.3 is not evidence of hybrid key exchange. Neither is AES-256.
- Confidential, NDA and private preview information is never accepted.
- Only a person can change a status, through a reviewed pull request.

Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

The dashboard is a static site with no sign-in, tracking or server. Workflows use the least access they need, and actions are pinned to commit SHAs. To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Limitations

- Records can lag behind the provider's documentation. Check the linked page before making a decision.
- The weekly check reports changes in PQC and TLS related text on pages already in the catalog. It cannot judge whether a change matters, or find new pages.
- Some sites may refuse automated requests. Those pages are reported as "could not be checked", never as changed.
- Change history starts on December 26, 2026. It shows what changed in this catalog, not why.
- Government and sovereign clouds are not assessed.

## More

- [Roadmap](docs/roadmap.md) and [expansion plan](docs/expansion.md)
- [Design system](DESIGN.md)
- [Security policy](SECURITY.md)

## License

[MIT](LICENSE). Product names are trademarks of their owners and are used only to identify the services described.
