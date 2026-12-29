# PQC Readiness Toolkit

An evidence-based catalog of which cloud connections have publicly documented post-quantum cryptography (PQC) support. It covers AWS, Cloudflare, Google Cloud and Microsoft Azure, with a dashboard, a weekly check for changed documentation and a feed of recent PQC news.

> This is an independent open-source project. It is not affiliated with, endorsed, certified or supported by any provider listed here.

![Overview page with the number of covered, not covered and unconfirmed connections for each provider](docs/images/overview.jpg)

## Why it exists

"Does my cloud support PQC?" has no single answer. Support differs by service, and by connection within a service. Azure Front Door documents hybrid key exchange between clients and its edge, for example, but the connection from Front Door to your origin is separate.

For each service, the catalog answers:

- What does the provider publicly document, and where?
- Which connections does it cover, and which does it not?
- Do you need to configure anything?
- What is still unconfirmed?

It is meant for cloud architects, security engineers and anyone planning a PQC migration.

| Service catalog | Service details |
|---|---|
| ![Service catalog with search and filters](docs/images/services.jpg) | ![Azure Front Door details with connection scope](docs/images/service-detail.jpg) |

### What it does not do

The catalog covers **documented** capability only. It does not inspect your cloud resources (**configured**) or record what a connection negotiated (**observed**). The optional [endpoint test](#test-a-real-endpoint) shows one connection from your computer and never changes a record. One level never proves the next.

"Not publicly confirmed" means that no public page from the provider confirms it. It does not mean unsupported. **Documented as Unsupported** is used only when the provider says so.

It does not score or rank providers. Each has a different number of records, so the counts are not comparable.

## How it works

```text
catalog/*/*.yaml ─▶ validate_catalog.py ──▶ build_catalog.py ──▶ catalog.json ──▶ React dashboard
      │                                                                          (GitHub Pages)
      └─ source URLs ──▶ check_documentation.py ──▶ report ──▶ GitHub issue ──▶ human review

news/sources.yaml ──▶ update_news.py ──▶ news.json ──▶ News page (separate from the catalog)
```

People edit YAML. Scripts validate it and generate one JSON file, which the dashboard reads. The weekly check opens review issues; it never changes a record. See [docs/architecture.md](docs/architecture.md).

## Run it locally

You need Python 3.12 or later and Node.js 22.12 or later.

```bash
python -m venv --clear .venv  # --clear replaces any environment made with another Python version
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python scripts/build_catalog.py  # Validates the YAML, then writes the JSON the site reads

cd dashboard
npm ci
npm run dev
```

Open the address that Vite prints. After editing YAML, run `python scripts/build_catalog.py` again and reload the page.

### Test a real endpoint

The "Test a site" page can test any address you type. The test is JavaScript in the page. A small local server carries its bytes, because browsers do not let a page open a raw connection:

```bash
npm run build --prefix dashboard
python scripts/serve.py          # Then open http://localhost:4173/#/simulator
```

The test itself needs no other software. The page can also run two other tools and shows how to use them yourself:

- **OpenSSL** completes real handshakes and also checks whether the certificate signatures are post-quantum. It needs version 3.5 or later (`openssl version`). On Windows, the copy that comes with Git is found automatically.
- **PowerShell** needs only Windows. It asks the server which group it selects, then stops. It also shows which groups Windows itself offers.

The PowerShell test also runs without the site:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\Test-PqcEndpoint.ps1 example.com:443
```

Test only endpoints you are allowed to test. The published site has no server, so it shows the OpenSSL command and the PowerShell code instead.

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

### Record the simulator's handshakes

The "Test a site" page replays real OpenSSL results. To record them again, use OpenSSL 3.5 or later. It connects only to your own computer.

```bash
python scripts/record_handshakes.py
```

### Refresh the news

```bash
python scripts/update_news.py    # Reads the feeds in news/sources.yaml
python scripts/build_catalog.py  # Publishes the result to the site's data folder
```

Headlines are picked by keyword and are not reviewed. They never affect a record.

## Design

[DESIGN.md](DESIGN.md) explains the visual system and tracks design work.

## Evidence rules

- Every claim cites a public page from the provider itself.
- TLS 1.3 is not evidence of hybrid key exchange. Neither is AES-256.
- Every capability states which connections are covered, not covered and not publicly confirmed.
- Conflicting or incomplete sources are marked **Conflicting evidence** or **Incomplete evidence**.
- Every record says when its pages were checked and, separately, whether a person has reviewed it.
- Confidential, NDA and private preview information is never accepted.
- Only a person can change a status, through a reviewed pull request.

To propose a change, open an issue or see [CONTRIBUTING.md](CONTRIBUTING.md). Every field is explained in [docs/catalog-schema.md](docs/catalog-schema.md).

## Deploy to GitHub Pages

1. Push the repository to GitHub with `main` as the default branch.
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run the **Deploy** workflow from the **Actions** tab.

The build uses relative paths, so it works under any repository name. No secrets are needed. The workflow also turns on the **Report a problem** and **Edit this record** links, which are hidden in local builds. To see them locally, set `VITE_REPO_URL` to `https://github.com/<owner>/<repository>` before building.

**Deploy** also runs every day to refresh the news.

Before you invite contributors, add reviewers to [CODEOWNERS](.github/CODEOWNERS) and follow the [maintainer setup](docs/contributing.md#maintainer-setup).

The **Monitor documentation** workflow runs every Monday and on demand. Issues must be enabled in the repository. GitHub pauses scheduled workflows in public repositories after 60 days without activity.

## Security

The dashboard is a static site with no sign-in, tracking or server. Workflows use the least access they need, and actions are pinned to commit SHAs. To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Limitations

- All 25 records were prepared with AI assistance from the cited pages. **They still need maintainer review.**
- Records can lag behind the provider's documentation. Check the linked page before making a decision.
- Providers do not always label a feature "generally available". When the status is this project's classification, the record says so.
- The monitor reports changes in PQC and TLS related text. It cannot judge whether a change is important, and it only watches pages already in the catalog.
- Some sites may refuse automated requests. Those pages are reported as "could not be checked", never as changed.
- Government and sovereign clouds are not assessed.

## Roadmap

Next come more services and deeper review. Later ideas include a read-only configuration scanner and a TLS testing lab. See [docs/roadmap.md](docs/roadmap.md).

## License

[MIT](LICENSE). Product names are trademarks of their owners and are used only to identify the services described.
