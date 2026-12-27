# Architecture

The toolkit is a set of files, four scripts and a static site. There is no server, database or sign-in.

## Components

| Part | Purpose |
|---|---|
| `catalog/*.yaml` | The source of truth. One file per service. |
| `schema/service.schema.json` | Allowed fields and values |
| `scripts/catalog_lib.py` | Loading, validation rules and derived statuses, shared by the scripts |
| `scripts/validate_catalog.py` | Prints each problem with its file and field. Exits 1 if there are any. |
| `scripts/build_catalog.py` | Validates, then writes `dashboard/public/catalog.json` |
| `scripts/check_documentation.py` | Compares source pages with their accepted baselines |
| `scripts/report_changes.py` | Opens or updates one GitHub issue per changed page |
| `monitoring/snapshots/` | Accepted baselines |
| `dashboard/` | React, TypeScript and Tailwind CSS site |

## Data flow

1. A contributor edits a YAML record in a pull request.
2. The **Validate** workflow checks it, and a maintainer reads the cited pages.
3. On merge, the **Deploy** workflow builds the JSON and the site.

Statuses and counts are derived in Python, once. The dashboard displays them and never decides them, so there is one place to review the rules.

The JSON is the same for the same input. It carries a content hash rather than a build time, and the hash appears in the site footer.

## Documentation monitoring

Each run fetches every page cited in the catalog and splits its main content into text blocks.

- **What counts as a change:** added or removed blocks that mention PQC, TLS or related terms. Menus, scripts, "last updated" lines, formatting and block order are ignored. Other text changes are counted in the report but raise no issue.
- **What a baseline stores:** a hash per block, plus the heading and a short excerpt for relevant blocks. It is not a copy of the page.
- **Failures are separate:** a timeout, block, missing page or unexpected redirect is reported as "could not be checked". It never counts as a change and never replaces a baseline. The run fails only if no page could be checked.
- **Baselines are accepted by people:** a maintainer runs `--accept` and commits the result. The workflow has read-only access to the code.
- **Issues are not duplicated:** each issue records its page and a fingerprint of the change. The same finding does nothing, even after its issue is closed. New content updates the open issue.

Requests have timeouts, limited retries with increasing delays, support for `Retry-After` and one second between requests to the same site. Set `MONITOR_USER_AGENT` to change how the monitor identifies itself.

## Security

- Source URLs must be on a short list of official Microsoft locations, and so must every redirect.
- Downloaded pages are size-limited and parsed as text. Nothing in them is executed.
- Page text is escaped before it goes into a report or issue.
- The site has a content security policy and loads nothing from other origins.
- Workflows start with minimal permissions. Only the monitor can write issues, and only the deploy job can publish.
- A text check looks for signs of confidential material. It is a safety net, not a replacement for review.

## Building on the catalog

Future modules should read `catalog.json` instead of parsing YAML or the dashboard. These parts are stable:

- `format_version`: a new major version means a breaking change
- service, capability, policy and evidence `id` values
- `service.resource_types`: Azure resource types, for matching deployed resources
- `connection_scope` names: for matching a test result to a claim

Results from a scanner or a TLS test are **configured** and **verified** facts about one environment. They must be stored separately and never written into this public catalog.
