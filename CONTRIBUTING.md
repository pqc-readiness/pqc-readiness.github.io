# Contributing

Corrections and new services are welcome. Accuracy matters more than coverage: an honest "not publicly confirmed" is better than a guess.

## What a catalog change must include

1. **A public page from the provider itself** that supports the claim
2. **The exact capability**, such as "hybrid key exchange for inbound TLS", not "PQC support"
3. **The availability status** the page states
4. **The algorithms** it names
5. **The connection scope**: which connections are covered, not covered and not verified
6. **Configuration requirements**, or a statement that none are needed
7. **The verification date**, meaning the day you actually read the page

[docs/contributing.md](docs/contributing.md) walks through the steps.

## What will not be accepted

- Confidential, internal, NDA or private preview information. **Do not put it in an issue or pull request either**, because both are public.
- Third-party blogs, forum answers or AI output as evidence
- TLS 1.3 or AES-256 support presented as hybrid PQC support
- "Unsupported" as a conclusion from missing documentation
- Guessed dates

## Review

- Someone other than the author reads the cited pages and approves the change. Passing checks are necessary but not enough.
- Provider employees are welcome. Say who you work for, and someone from outside that company approves.
- AI can help draft a record, but a person checks every claim. AI cannot approve one.
- No workflow changes a status.
- We do not score or rank providers.

## Good first contributions

Look for issues labeled **good first issue**, or pick one of these:

- Review one record against its pages. Use **Review this record** on its page, or [edit the file yourself](docs/contributing.md#review-a-record).
- Re-check a record marked "check due".
- Fix a link that moved.
- Check whether a "not publicly confirmed" service now has a page that confirms it.

## Code changes

Run the [local checks](docs/development.md#check-your-changes) and add a test for any changed behavior. Keep pull requests small. If you upgrade a GitHub Action, pin it to a full commit SHA.

By contributing, you agree to license your work under the [MIT License](LICENSE).
