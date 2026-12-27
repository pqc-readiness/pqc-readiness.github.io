# Azure PQC Readiness Toolkit

An evidence-based catalog of which Azure connections have publicly documented post-quantum cryptography (PQC) support, with a dashboard to explore it and a weekly check that the source documentation has not changed.

> This is an independent open-source project. It is not affiliated with, endorsed, certified or supported by Microsoft.

![Overview page with service counts and hybrid PQC coverage for each connection](docs/images/overview.jpg)

## Why it exists

"Does Azure support PQC?" has no single answer. Support differs by service, and by connection within a service. Azure Front Door documents hybrid key exchange between clients and its edge, for example, but the connection from Front Door to your origin is separate.

For each service, the catalog answers:

- What does Microsoft publicly document, and where?
- Which connections does it cover, and which does it not?
- Do you need to configure anything?
- What is still unconfirmed?

It is meant for cloud architects, security engineers and anyone planning a PQC migration.

| Service catalog | Service details |
|---|---|
| ![Service catalog with search and filters](docs/images/services.jpg) | ![Azure Front Door details with connection scope](docs/images/service-detail.jpg) |

### What it does not do

The catalog covers **documented** capability only. It does not inspect your Azure resources (**configured**) or test what a connection negotiated (**verified**). One level never proves the next.

"Not publicly confirmed" means that no confirming public Microsoft source was found. It does not mean unsupported.

## How it works

```text
catalog/*.yaml ──▶ validate_catalog.py ──▶ build_catalog.py ──▶ catalog.json ──▶ React dashboard
      │                                                                          (GitHub Pages)
      └─ source URLs ──▶ check_documentation.py ──▶ report ──▶ GitHub issue ──▶ human review
```

People edit YAML. Scripts validate it and generate one JSON file, which the dashboard reads. The weekly check opens review issues; it never changes a record. See [docs/architecture.md](docs/architecture.md).

## Run it locally

You need Python 3.12 or later and Node.js 22.12 or later.

```bash
python -m venv --clear .venv  # --clear replaces any environment made with another Python version
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python scripts/build_catalog.py  # Validates the YAML, then writes dashboard/public/catalog.json

cd dashboard
npm ci
npm run dev
```

Open the address that Vite prints. After editing YAML, run `python scripts/build_catalog.py` again and reload the page.

### Check your changes

From the repository root:

```bash
python scripts/validate_catalog.py
python -m pytest
python scripts/build_catalog.py
npm test --prefix dashboard
npm run build --prefix dashboard
```

The tests never use the network.

### Check the documentation for changes

```bash
python scripts/check_documentation.py                             # Check every source
python scripts/check_documentation.py --service azure-front-door  # Check one service
python scripts/report_changes.py --dry-run                        # Preview the issues
```

After reviewing a change, and updating the record if needed, save the page as the new baseline and include it in your pull request:

```bash
python scripts/check_documentation.py --accept --url "<source URL>"
```

## Evidence rules

- Every claim cites an official public Microsoft page.
- TLS 1.3 is not evidence of hybrid key exchange. Neither is AES-256.
- Every capability states which connections are covered, not covered and not verified.
- Conflicting or incomplete sources are marked **Requires Review**.
- Confidential, NDA and private preview information is never accepted.
- Only a person can change a status, through a reviewed pull request.

To propose a change, see [CONTRIBUTING.md](CONTRIBUTING.md). Every field is explained in [docs/catalog-schema.md](docs/catalog-schema.md).

## Deploy to GitHub Pages

1. Push the repository to GitHub with `main` as the default branch.
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run the **Deploy** workflow from the **Actions** tab.

The build uses relative paths, so it works under any repository name. No secrets are needed.

The **Monitor documentation** workflow runs every Monday and on demand. Issues must be enabled in the repository. GitHub pauses scheduled workflows in public repositories after 60 days without activity.

## Security

The dashboard is a static site with no sign-in, tracking or server. Workflows use the least access they need, and actions are pinned to commit SHAs. To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Limitations

- The first 10 records were prepared with AI assistance from the cited pages. **They still need maintainer review.**
- Records can lag behind Microsoft documentation. Check the linked page before making a decision.
- Microsoft does not always label a feature "generally available". When the status is this project's classification, the record says so.
- The monitor reports changes in PQC and TLS related text. It cannot judge whether a change is important, and it only watches pages already in the catalog.
- Some sites may refuse automated requests. Those pages are reported as "could not be checked", never as changed.
- Sovereign clouds are not assessed.

## Roadmap

Next come more services and deeper review. Later ideas include a read-only configuration scanner and a TLS testing lab. See [docs/roadmap.md](docs/roadmap.md).

## License

[MIT](LICENSE). Microsoft and Azure are trademarks of the Microsoft group of companies.
