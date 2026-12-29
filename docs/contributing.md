# Updating the catalog

Read the [contribution rules](../CONTRIBUTING.md) first. For setup, see [Run it locally](development.md#run-it-locally).

## Add a service

1. **Find the sources.** Start with the service's TLS or encryption page in the provider's documentation. Check whether the page names hybrid groups such as X25519MLKEM768, and for which connection.
2. **Copy the closest record.** Use `catalog/azure/azure-front-door.yaml` for confirmed support, `catalog/azure/azure-storage.yaml` for unconfirmed support, `catalog/aws/aws-site-to-site-vpn.yaml` for IPsec, and `catalog/palo-alto-networks/pan-os-site-to-site-vpn.yaml` for support that depends on a product version. Put the file in the provider's folder and name it after the service ID.
3. **List every connection.** Put each one under `supported`, `not_covered` or `not_verified`. Use `not_covered` only when a page excludes it.
4. **Record what you read.** Add each page to `evidence` with the date you read it. Write what the pages say in `provider_statement`, and your own reasoning in `status_basis`.
5. **Add versions and platforms** in `applies_to` if you run the product yourself, such as a firewall, and the pages state them. See [Versions and platforms](catalog-schema.md#versions-and-platforms).
6. **Validate and preview:**

   ```bash
   python scripts/validate_catalog.py
   python scripts/build_catalog.py
   npm run dev --prefix dashboard
   ```

7. **Create the monitoring baselines** for the new pages:

   ```bash
   python scripts/check_documentation.py --service <service-id> --accept
   ```

8. **Open a pull request** with the YAML file and the new files in `monitoring/snapshots/`.

If a connection type is missing, add it to the `connection` list in the schema and explain why in the pull request.

## Review a record

The easiest way is **Review this record** on the record's page. It opens a GitHub form, and a maintainer does the rest. To edit the file yourself:

1. Open every page in the record's `evidence` and compare it with the claims.
2. Correct the record if needed.
3. Update `last_checked` on each page and `last_verified` to the day you read them.
4. Set `reviewed_by` to your GitHub username and `reviewed_on` to today, and remove "Maintainer review pending" from `method`. Your name then appears on the public site. Leave both `null` if you do not want that.

These fields may only name a person who opened the pages and agreed to be named. Never name an AI tool.

### Accept a review from the form

A review form is a proposal. Reviews are not votes: one careful reading counts, and a number of approvals does not.

1. Check that the record has not changed since the date in the form. If it has, ask the reviewer to look again.
2. Open the pages for anything the reviewer corrected or questioned, and check it yourself. Accept only the provider's own public pages as evidence.
3. If the reviewer works for the provider, someone who does not must approve the pull request.
4. If the record matches its pages, or once it is corrected, and the reviewer agreed to be named, set `reviewed_by` to the GitHub account that opened the issue and `reviewed_on` to the date in the form. Remove "Maintainer review pending" from `method`. Without that agreement, leave both `null`.
5. Update `last_checked` and `last_verified` only for pages that were read, to the day they were read.
6. Open a pull request that links the issue.

The site marks a record "check due" when the oldest page behind its hybrid claim was read more than 90 days ago.

## Add a provider

1. Add its ID and name to `PROVIDERS` and its official sites to `OFFICIAL_SOURCES` in `scripts/catalog_lib.py`. Add a resource type pattern if it has one.
2. Add the ID to `provider` in the schema.
3. Create `catalog/<provider>/` with at least one record, and add at least one feed to `news/sources.yaml`.
4. Name at least one reviewer in `CODEOWNERS`.

## Handle a documentation change issue

1. Read the page itself. The issue shows only short excerpts.
2. Decide whether the record is still right, and update it if not.
3. Update `last_checked` for that page. Update `last_verified` if you reviewed the whole record.
4. Accept the page and commit the new baseline:

   ```bash
   python scripts/check_documentation.py --accept --url "<source URL>"
   ```

5. Open a pull request that links the issue. Close the issue when it merges.

Accepting a page saves whatever it says at that moment, so read it right before you accept it.

## Review checklist

- [ ] I opened every cited page, and it says what the record claims.
- [ ] The status matches the provider's wording, or `status_basis` explains the difference.
- [ ] No connection is marked covered by assumption.
- [ ] Limits and fallback behavior are stated.
- [ ] Nothing comes from a confidential or nonpublic source.

## Reviewers

Each provider folder should have at least one person who reads that provider's documentation and reviews its records. Usernames go in [CODEOWNERS](../.github/CODEOWNERS).

| Folder | Reviewer |
|---|---|
| `catalog/akamai/` | None yet |
| `catalog/aws/` | None yet |
| `catalog/azure/` | None yet |
| `catalog/cloudflare/` | None yet |
| `catalog/fastly/` | None yet |
| `catalog/google-cloud/` | None yet |
| `catalog/ibm-cloud/` | None yet |
| `catalog/oracle-cloud/` | None yet |
| `catalog/palo-alto-networks/` | None yet |

A folder without a reviewer is unmaintained. Its records stay online with their dates, but nobody has promised to update them.

## Maintainer setup

Do this once on GitHub:

1. Replace the placeholders in `CODEOWNERS` and update the table above.
2. Protect `main`: require a pull request, one approval, a code owner review and the **Validate** check. When there are enough reviewers, ask for two approvals on status changes.
3. Create the labels `review`, `correction`, `new-service`, `documentation-report` and `good first issue`. GitHub ignores a form's label if it does not exist. The monitor creates `documentation-change` itself. Keep that one for the monitor.
4. Turn on private vulnerability reporting.

Use **good first issue** for small tasks with a clear end, such as re-checking one record or fixing one link.
