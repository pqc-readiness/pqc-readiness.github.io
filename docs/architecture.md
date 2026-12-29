# Architecture

The toolkit is a set of files, a few scripts and a static site. There is no server, database or sign-in.

## Components

| Part | Purpose |
|---|---|
| `catalog/<provider>/*.yaml` | The source of truth. One file per service, in its provider's folder. |
| `schema/service.schema.json` | Allowed fields and values |
| `scripts/catalog_lib.py` | Loading, validation rules and derived statuses, shared by the scripts |
| `scripts/validate_catalog.py` | Prints each problem with its file and field. Exits 1 if there are any. |
| `scripts/build_catalog.py` | Validates, then writes `catalog.json` and `news.json` to `dashboard/public/` |
| `scripts/build_history.py` | Compares catalog versions between git commits and writes `history.json` |
| `scripts/check_documentation.py` | Compares source pages with their accepted baselines |
| `scripts/report_changes.py` | Opens or updates one GitHub issue per changed, missing or moved page |
| `scripts/update_news.py` | Collects headlines from the feeds in `news/sources.yaml` |
| `monitoring/snapshots/` | Accepted baselines |
| `scripts/serve.py` | Serves the built site locally, with the endpoint test |
| `scripts/Test-PqcEndpoint.ps1` | Tests an endpoint with Windows PowerShell only |
| `scripts/record_handshakes.py` | Records local OpenSSL handshakes for the simulator |
| `news/` | Feed list and the latest collected headlines |
| `dashboard/` | React, TypeScript and Tailwind CSS site |

## Data flow

1. A contributor edits a YAML record in a pull request.
2. The **Validate** workflow checks it, and a maintainer reads the cited pages.
3. On merge, the **Deploy** workflow builds the JSON and the site.

Statuses and counts are derived in Python, once. The dashboard displays them and never decides them, so there is one place to review the rules. The one exception is "check due", which depends on today's date: the browser shows it when a page behind the hybrid claim was read more than 90 days ago.

The JSON is the same for the same input. It carries a content hash rather than a build time, and the hash appears in the site footer.

## Change history

`history.json` lists added and removed services, and changes to statuses, connections, algorithms, requirements, sources, checks and reviews. It is generated from git and never committed.

- Reworded text, formatting, moved files and new schema versions are not changes.
- Each change names its commit and evidence. It says what changed in the catalog, not why, because git cannot show whether the provider or this project was the cause.
- The build needs every commit. It stops on a shallow clone, because partial history would be wrong. The workflows check out with `fetch-depth: 0`.
- During **Deploy**, open monitoring issues are read and matched to cited pages. The site then marks those pages as waiting for review. If they cannot be read, the site says nothing about them.

## Documentation monitoring

Each run fetches every page cited in the catalog and splits its main content into text blocks.

- **What counts as a change:** added or removed blocks that mention PQC, TLS or related terms. Notes and hidden tabs count as content. Menus, scripts, "last updated" lines, formatting and block order are ignored. Other text changes are counted in the report but raise no issue.
- **What a baseline stores:** a hash per block, plus the heading and a short excerpt for relevant blocks. It is not a copy of the page.
- **Failures are separate:** a timeout, block or redirect to another site is reported as "could not be checked". It never counts as a change and never replaces a baseline. The run fails only if no page could be checked.
- **Missing and moved pages open an issue** when a second look 30 seconds later gives the same answer. They never change a status.
- **Baselines are accepted by people:** a maintainer runs `--accept` and commits the result. The workflow has read-only access to the code.
- **Issues are not duplicated:** each issue records its page and a fingerprint of the change. The same finding does nothing, even after its issue is closed. New content updates the open issue.

Requests have timeouts, limited retries with increasing delays, support for `Retry-After` and one second between requests to the same site. Set `MONITOR_USER_AGENT` to change how the monitor identifies itself.

## News

News is separate from the catalog. No news code reads or changes a record.

- `update_news.py` reads RSS and Atom feeds from the providers, NIST, the IETF and the UK NCSC. It keeps items whose headline, or summary for some feeds, contains a post-quantum term.
- Only the headline, link, date and source are stored. Items are kept for a year, up to 100.
- Links must use HTTPS and point to the source's own site. Headlines are stored as plain text.
- A feed that fails keeps its earlier items and its earlier check date.
- The daily **Deploy** run also reads the `news.json` already on the site, so older headlines stay after they leave a feed. Nothing is committed. If that file exists but cannot be read, the run stops and the current site stays up.

## Handshake simulator

The "Test a site" page teaches how the groups offered by a client and supported by a server decide the outcome. It is separate from the catalog and is not evidence about any service.

- `record_handshakes.py` runs an OpenSSL client and server against each other on `127.0.0.1` for every combination on the page. It writes the results to `dashboard/src/handshakes.json`, which is committed.
- The page replays those results. It contains no logic that predicts an outcome, and it makes no connections.
- It also builds the matching `openssl s_client` command for the user to run. Only a valid host name and port can enter the command, and the host name leaves the page only when the user starts a test.

### Endpoint test

Browsers do not let a page choose TLS groups, read the negotiated one or open a raw connection. `scripts/serve.py` fills that gap on the user's computer. It serves the built site and adds `GET /api/status`, `POST /api/relay` and `POST /api/test`.

- Each test makes four TLS 1.3 attempts: one for each hybrid group and one with classical groups as a baseline.
- The main test is JavaScript, in `dashboard/src/tlsProbe.ts`. It builds each ClientHello and reads the answer. `/api/relay` only carries the bytes: one ClientHello out, one TLS record back.
- `/api/test` runs OpenSSL, which completes the handshakes, or PowerShell.
- Only OpenSSL gets as far as the certificate. The page calls a connection fully post-quantum only when the key exchange is hybrid and the handshake signature and every certificate signature below the root are post-quantum. An unknown algorithm is reported as "could not tell". Trust and validity are not checked.
- PowerShell cannot read the negotiated group, because [Windows does not report it](https://learn.microsoft.com/security/saf/foundations/tls-1-3#developer-guidance). Like the JavaScript test, the script sends its own ClientHello with one group and no key share, so the server must name its choice in a HelloRetryRequest. The handshake stops there, so the page says "selects", not "works".
- "No hybrid PQC" needs a working baseline and a clear refusal of every hybrid group. Anything less is reported as "could not tell".
- The server listens on `127.0.0.1` only. It checks the `Host` and `Origin` headers and a custom header, so other websites cannot use it to reach a private network.
- It accepts only a valid host name and port, and passes them to a tool without a shell. The relay sends nothing but a well-formed ClientHello.
- Results are not stored, logged or added to the catalog.

The published site has no server. A hosted version would let strangers send traffic from it, so it would need authentication, rate limits and blocked private addresses.

## Exports and comparison

Both run in the browser, on the results on screen.

- **CSV** has one row for every connection of the capabilities that match the filters. Cells that a spreadsheet could run as a formula start with an apostrophe.
- **JSON** holds the complete records and the hash of the catalog they came from.
- **Compare** lines up capabilities only when their type and protocol are the same. Otherwise it says "No equivalent recorded". It never names a winner.

## Security

- Source URLs must be on a short list of official locations for that provider. Redirects must also stay on an official location.
- Downloaded pages are size-limited and parsed as text. Nothing in them is executed.
- Page text is escaped before it goes into a report or issue.
- The site has a content security policy and loads nothing from other origins.
- Workflows start with minimal permissions. Only the monitor can write issues, and only the deploy job can publish.
- A text check looks for signs of confidential material. It is a safety net, not a replacement for review.

## Building on the catalog

Future modules should read `catalog.json` instead of parsing YAML or the dashboard. These parts are stable:

- `format_version`: a new major version means a breaking change
- service, capability, policy and evidence `id` values
- `service.provider` and `service.resource_types`: the provider's own resource type names, for matching deployed resources
- `connection_scope` names: for matching a test result to a claim

Results from a scanner or a TLS test are **configured** and **observed** facts about one environment. They must be stored separately and never written into this public catalog.
