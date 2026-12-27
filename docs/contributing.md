# Updating the catalog

Read the [contribution rules](../CONTRIBUTING.md) first. For setup, see [Run it locally](../README.md#run-it-locally).

## Add a service

1. **Find the sources.** Start with the service's TLS or encryption page on Microsoft Learn. Check whether the page names hybrid groups such as X25519MLKEM768, and for which connection.
2. **Copy the closest record.** Use `catalog/azure-front-door.yaml` for confirmed support and `catalog/azure-storage.yaml` for unconfirmed support. Name the file after the service ID.
3. **List every connection.** Put each one under `supported`, `not_covered` or `not_verified`. Use `not_covered` only when a page excludes it.
4. **Record what you read.** Add each page to `evidence` with the date you read it.
5. **Validate and preview:**

   ```bash
   python scripts/validate_catalog.py
   python scripts/build_catalog.py
   npm run dev --prefix dashboard
   ```

6. **Create the monitoring baselines** for the new pages:

   ```bash
   python scripts/check_documentation.py --service <service-id> --accept
   ```

7. **Open a pull request** with the YAML file and the new files in `monitoring/snapshots/`.

If a connection type is missing, add it to the `connection` list in the schema and explain why in the pull request.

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
- [ ] The status matches Microsoft's wording, or `status_basis` explains the difference.
- [ ] No connection is marked covered by assumption.
- [ ] Limits and fallback behavior are stated.
- [ ] Nothing comes from a confidential or nonpublic source.
