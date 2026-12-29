# Development

How to run, test, maintain and deploy the project.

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

## Test a real endpoint

On the published site, the "Test a site" page gives visitors a command to run themselves. When you serve it locally, it can test any address you type. The test is JavaScript in the page. A small local server carries its bytes, because browsers do not let a page open a raw connection:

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

## Check your changes

From the repository root:

```bash
python scripts/validate_catalog.py
python -m pytest
python scripts/build_catalog.py
npm test --prefix dashboard
npm run build --prefix dashboard
```

The tests never use the network.

## Check the documentation for changes

```bash
python scripts/check_documentation.py                             # Check every source
python scripts/check_documentation.py --service azure-front-door  # Check one service
python scripts/report_changes.py --dry-run                        # Preview the issues
```

After reviewing a change, and updating the record if needed, save the page as the new baseline and include it in your pull request:

```bash
python scripts/check_documentation.py --accept --url "<source URL>"
```

## Record the simulator's handshakes

The "Test a site" page replays real OpenSSL results. To record them again, use OpenSSL 3.5 or later. It connects only to your own computer.

```bash
python scripts/record_handshakes.py
```

## Refresh the news

```bash
python scripts/update_news.py    # Reads the feeds in news/sources.yaml
python scripts/build_catalog.py  # Publishes the result to the site's data folder
```

Headlines are picked by keyword and are not reviewed. They never affect a record.

## Deploy to GitHub Pages

1. Push the repository to GitHub with `main` as the default branch.
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run the **Deploy** workflow from the **Actions** tab.

The build uses relative paths, so it works under any repository name. No secrets are needed. The workflow also turns on the **Review this record**, **Report a problem** and **Edit this record** links, which are hidden in local builds. To see them locally, set `VITE_REPO_URL` to `https://github.com/<owner>/<repository>` before building.

**Deploy** also runs every day to refresh the news.

Before you invite contributors, add reviewers to [CODEOWNERS](../.github/CODEOWNERS) and follow the [maintainer setup](contributing.md#maintainer-setup).

The **Monitor documentation** workflow runs every Monday and on demand. Issues must be enabled in the repository. GitHub pauses scheduled workflows in public repositories after 60 days without activity.
