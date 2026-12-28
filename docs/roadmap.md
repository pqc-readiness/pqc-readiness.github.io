# Roadmap

These are ideas for this project, not commitments. They say nothing about any provider's plans.

## Now: the catalog

25 services from AWS, Cloudflare, Google Cloud and Microsoft Azure, a dashboard, weekly documentation checks and a daily news refresh.

## Next

- Maintainer review of the 25 records
- A reviewer for each provider
- More services from the current providers
- More providers, such as Akamai and Fastly
- Firewall vendors. These need extra fields for product version and platform.
- Government and sovereign cloud differences, where they are documented
- A history of status changes
- An outreach list of documentation gaps to raise with providers

## Later

None of these exist yet.

| Module | What it would do | What to settle first |
|---|---|---|
| **Readiness Scanner** | Read cloud settings and compare them with the catalog | Least-privilege, read-only access, and results that stay with the user |
| **TLS Validation Lab** | Test many endpoints from several places and keep the results. Today, `scripts/serve.py` tests one at a time from your computer | Test only endpoints the user is allowed to test |
| **Architecture Advisor** | Show coverage along a path, such as client, Front Door, gateway, then app | Never present partial coverage as end to end |
| **Continuous Monitoring** | Track configuration and test results over time | Where private results are stored |
| **AI Assistant** | Answer questions using catalog records and their sources | Cite evidence and say when something is unknown |

[Building on the catalog](architecture.md#building-on-the-catalog) describes the data these modules can rely on.
