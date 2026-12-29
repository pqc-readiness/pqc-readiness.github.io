# Expansion plan

How the catalog should grow. **Nothing here is a status claim about any service.** The candidates have no record yet.

## Review before growth

None of the 30 records has been reviewed by a person. Adding services now would grow the least trusted part of the project. A new provider or category should wait until:

1. at least five existing records have a named reviewer, and
2. someone has agreed to review records for the provider being added.

**One exception so far:** the maintainer asked for Akamai, Fastly, IBM Cloud and Oracle Cloud before this rule was met. Each has one record, and nobody has agreed to review them yet. The same goes for Palo Alto Networks, added to test the version and platform fields.

## Where the gaps are

Number of records, by category and provider:

| Category | Akamai | AWS | Cloudflare | Fastly | Google Cloud | IBM Cloud | Azure | Oracle Cloud | Palo Alto Networks |
|---|---|---|---|---|---|---|---|---|---|
| Networking | 1 | 3 | 3 | 1 | 2 | 0 | 3 | 0 | 1 |
| Compute | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |
| Containers | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 |
| Storage | 0 | 1 | 0 | 0 | 1 | 0 | 1 | 0 | 0 |
| Databases | 0 | 1 | 0 | 0 | 1 | 0 | 2 | 1 | 0 |
| Security | 0 | 1 | 1 | 0 | 1 | 1 | 1 | 0 | 0 |

A zero means only that there is no record. It says nothing about the provider.

API management, messaging and identity have no category yet. Add one when its first record is ready, because it changes the schema.

## Candidate services

These pages were read on December 29, 2026. "PQC on the page" says only whether the text mentions post-quantum cryptography. A "Yes" is not evidence of support, and a "No" is not evidence against it.

### Azure

| Service | Page read | PQC on the page | To settle first |
|---|---|---|---|
| Azure API Management | [Protocols and ciphers](https://learn.microsoft.com/en-us/azure/api-management/api-management-howto-manage-protocols-ciphers) | No | Client and backend connections are configured separately, so they need separate scope entries. |
| Azure Service Bus | [Minimum TLS version](https://learn.microsoft.com/en-us/azure/service-bus-messaging/transport-layer-security-enforce-minimum-version) | No | Is there a page about key exchange groups? This one covers TLS versions only. |
| Azure Event Hubs | [Minimum TLS version](https://learn.microsoft.com/en-us/azure/event-hubs/transport-layer-security-enforce-minimum-version) | No | AMQP, Kafka and HTTPS are separate protocols. Are they documented separately? |
| Microsoft Entra ID | [Releases and announcements](https://learn.microsoft.com/en-us/entra/fundamentals/whats-new)<br>[TLS 1.2 support](https://learn.microsoft.com/en-us/troubleshoot/entra/entra-id/ad-dmn-services/enable-support-tls-environment) | No<br>No | Sign-in connections and token signatures are different capabilities. |
| Azure ExpressRoute | [About encryption](https://learn.microsoft.com/en-us/azure/expressroute/expressroute-about-encryption) | No | MACsec here uses pre-shared keys. The schema has no way to describe that yet. |

### AWS

| Service | Page read | PQC on the page | To settle first |
|---|---|---|---|
| Amazon API Gateway | [Supported security policies](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-security-policies-list.html) | Yes | Which endpoint types and API types can use each policy, and what is the default? |
| AWS Certificate Manager | [Data protection](https://docs.aws.amazon.com/acm/latest/userguide/data-protection.html)<br>[Certificate characteristics](https://docs.aws.amazon.com/acm/latest/userguide/acm-certificate-characteristics.html) | No<br>No | Certificates are about authentication, so this needs a signature capability, not a key exchange one. |
| Amazon EKS | [Infrastructure security](https://docs.aws.amazon.com/eks/latest/userguide/infrastructure-security.html)<br>[Cluster API server endpoint](https://docs.aws.amazon.com/eks/latest/userguide/cluster-endpoint.html) | No<br>No | The API server and workload ingress are separate connections. |
| AWS Secrets Manager | [Data protection](https://docs.aws.amazon.com/secretsmanager/latest/userguide/data-protection.html) | Yes | Which clients offer hybrid key exchange, and is it on by default? |

### Google Cloud

| Service | Page read | PQC on the page | To settle first |
|---|---|---|---|
| Google Kubernetes Engine | [Cluster trust](https://docs.cloud.google.com/kubernetes-engine/docs/concepts/cluster-trust) | No | The control plane and workload ingress are separate connections. |
| Apigee | [Options for configuring TLS](https://docs.cloud.google.com/apigee/docs/api-platform/system-administration/options-configuring-tls) | No | Apigee X, hybrid and Edge are different products with different documentation. |
| Certificate Manager | [Overview](https://docs.cloud.google.com/certificate-manager/docs/overview) | No | Certificates are about authentication, so this needs a signature capability. |

### Cloudflare

| Service | Page read | PQC on the page | To settle first |
|---|---|---|---|
| Cloudflare R2 | [S3 API compatibility](https://developers.cloudflare.com/r2/api/s3/api/)<br>[PQC in Cloudflare products](https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/) | No<br>Yes | Public buckets and the S3 API are different endpoints. Which does the product page mean? |
| Cloudflare Access | [PQC in Cloudflare products](https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/)<br>[PQC in Cloudflare One](https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-and-zero-trust/) | Yes<br>Yes | User to edge and edge to application are separate connections. |

### IBM Cloud

| Service | Page read | PQC on the page | To settle first |
|---|---|---|---|
| IBM Cloud Internet Services | [Post-quantum cryptography in CIS](https://cloud.ibm.com/docs/cis?topic=cis-cis-pqc-overview) | Yes | The page covers edge to origin but names no algorithm and does not say whether it is on by default. |

### Oracle Cloud

| Service | Page read | PQC on the page | To settle first |
|---|---|---|---|
| OCI Load Balancer | [Cipher suites](https://docs.oracle.com/en-us/iaas/Content/Balance/Tasks/managingciphersuites.htm) | No | Is there a page about key exchange groups? |
| OCI Site-to-Site VPN | [Supported IPSec parameters](https://docs.oracle.com/en-us/iaas/Content/Network/Reference/supportedIPsecparams.htm) | No | Is there a page about additional key exchanges in IKEv2? |

Start with services whose own pages mention PQC, because a record can then cite direct evidence: Amazon API Gateway, AWS Secrets Manager, Cloudflare Access and Cloudflare R2.

To add one, follow [Add a service](contributing.md#add-a-service). Read the pages again on the day you write the record.

## Providers that need a different approach

| Who | Why the current model does not fit | What to do first |
|---|---|---|
| **Firewall and security vendors** | Support depends on the software version, hardware model and license. Records can now state versions and platforms, but a license can only be a requirement in words. | Have a person review the first vendor record before adding a second. |
| **Government and sovereign clouds** | A feature in the public cloud may be missing, late or named differently. | Give each its own scope with its own evidence. Never copy a status from the public cloud. |

### Firewall and security vendors

A capability can state its minimum versions and platforms in [`applies_to`](catalog-schema.md#versions-and-platforms). **Palo Alto Networks** was chosen to test this because one page lists a version for each feature and names the hardware. Its first record covers site-to-site VPN: hybrid keys from PAN-OS 11.2 and RFC 8784 pre-shared keys from 11.1.

These candidates have no record yet. The pages were read on December 29, 2026.

| Vendor | Page read | What it covers | To settle first |
|---|---|---|---|
| Palo Alto Networks, TLS decryption | [Support for post-quantum features](https://docs.paloaltonetworks.com/network-security/quantum-security/administration/quantum-security-concepts/support-for-quantum-features)<br>[Decryption profiles](https://docs.paloaltonetworks.com/network-security/decryption/administration/enabling-decryption/create-decryption-profile) | Post-quantum TLS 1.3 for traffic the firewall decrypts | It needs its own record, because a record has only one hybrid capability. One page says PAN-OS 12.1 and the other says 12.1.2. |
| Fortinet | [Post-quantum cryptography for IPsec key exchange](https://docs.fortinet.com/document/fortigate/8.0.3/administration-guide/229631/post-quantum-cryptography-for-ipsec-key-exchange) | Hybrid key exchange for IPsec VPN on FortiGate | The [release page](https://docs.fortinet.com/document/fortigate/7.6.0/new-features/229631/enhancing-security-with-post-quantum-cryptography-for-ipsec-key-exchange-7-6-1) names FortiOS 7.6.1. Which models does it apply to? |
| Cisco | [Post-quantum cryptography in IKEv2](https://www.cisco.com/c/en/us/td/docs/routers/ios-xe/security-vpn/security-vpn/m-pqc-ikev2.html) | Hybrid key exchange in IKEv2 for routers, on 8000 Series Secure Routers from IOS XE 26.1 | This covers routers only. No page was found for Cisco Secure Firewall. |
| Zscaler | [How to govern and inspect post-quantum traffic](https://www.zscaler.com/blogs/product-insights/future-proofing-enterprise-traffic-how-govern-and-inspect-post-quantum) | Inspection of hybrid post-quantum TLS in Zscaler Internet Access | This is a blog post. Find a help page that states availability. As a cloud service, it may need no version field. |
