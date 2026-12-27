# Roadmap

These are ideas for this project, not commitments. They say nothing about Microsoft's plans.

## Now: the catalog

Ten services, a dashboard and weekly documentation checks.

## Next

- Maintainer review of the first 10 records
- More services, such as API Management, Azure Firewall, Container Apps, ExpressRoute, Event Hubs, Service Bus and Virtual WAN
- Sovereign cloud differences, where they are documented
- A history of status changes
- An outreach list of documentation gaps to raise with Microsoft

## Later

None of these exist yet.

| Module | What it would do | What to settle first |
|---|---|---|
| **Readiness Scanner** | Read Azure settings and compare them with the catalog | Least-privilege, read-only access, and results that stay with the user |
| **TLS Validation Lab** | Test which key exchange group a connection negotiates | Test only endpoints the user is allowed to test |
| **Architecture Advisor** | Show coverage along a path, such as client, Front Door, gateway, then app | Never present partial coverage as end to end |
| **Continuous Monitoring** | Track configuration and test results over time | Where private results are stored |
| **AI Assistant** | Answer questions using catalog records and their sources | Cite evidence and say when something is unknown |

[Building on the catalog](architecture.md#building-on-the-catalog) describes the data these modules can rely on.
