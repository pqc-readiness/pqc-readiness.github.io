# Contributing

Corrections and new services are welcome. Accuracy matters more than coverage: an honest "not publicly confirmed" is better than a guess.

## What a catalog change must include

1. **An official public Microsoft page** that supports the claim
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

A maintainer reads the cited pages before any catalog change is published. Passing checks are necessary but not enough. No workflow changes a status.

## Code changes

Run the [local checks](README.md#check-your-changes) and add a test for any changed behavior. Keep pull requests small. If you upgrade a GitHub Action, pin it to a full commit SHA.

By contributing, you agree to license your work under the [MIT License](LICENSE).
