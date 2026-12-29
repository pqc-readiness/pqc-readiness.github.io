# Roadmap

These are ideas for this project, not commitments. They say nothing about any provider's plans.

## Now: the catalog

30 services from Akamai, AWS, Cloudflare, Fastly, Google Cloud, IBM Cloud, Microsoft Azure, Oracle Cloud and Palo Alto Networks, a dashboard with comparison, exports and change history, weekly documentation checks and a daily news refresh.

## Next

- Maintainer review of the 30 records
- A reviewer for each provider
- More services and providers, in the order set out in the [expansion plan](expansion.md)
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
