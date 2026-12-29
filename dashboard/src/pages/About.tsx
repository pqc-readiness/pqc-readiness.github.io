import type { ReactNode } from 'react'
import { BulletList, CONTAINER, ExternalLink, PageHeader, SectionTitle, Strand } from '../components'

export function About() {
  return (
    <>
      <PageHeader title="About this toolkit" lead="What post-quantum key exchange protects, how to read this catalog, and what it cannot tell you." />
      <div className={`${CONTAINER} divide-y divide-line pb-12`}>
        <Topic title="What is post-quantum cryptography?">
          <p>Much of today's key exchange and digital signing relies on math that a large quantum computer could solve. Post-quantum cryptography (PQC) uses algorithms designed to resist both classical and quantum attacks.</p>
          <p>Encrypted traffic recorded today could be decrypted later if its key exchange is broken. That makes key exchange an early priority for data that must stay confidential for years.</p>
        </Topic>
        <Topic title="What is hybrid key exchange?">
          <p>A hybrid exchange combines a classical method, such as X25519, with a post-quantum one, such as ML-KEM. The session keys depend on both, so the connection stays protected as long as either one holds.</p>
          <dl className="space-y-3 py-2">
            <div className="flex items-center gap-x-5"><dt className="px-2.5"><Strand state="supported" className="w-24" /><span className="sr-only">Double line</span></dt><dd>Hybrid: two exchanges, one set of keys</dd></div>
            <div className="flex items-center gap-x-5"><dt className="px-2.5"><Strand state="not_covered" className="w-24" /><span className="sr-only">Single line</span></dt><dd>Classical: one exchange</dd></div>
          </dl>
          <p>It protects the keys for a session. It does not make certificates or signatures post-quantum.</p>
        </Topic>
        <Topic title="Why TLS 1.3 is not enough">
          <p>Hybrid key exchange needs TLS 1.3, but TLS 1.3 does not guarantee it. Client and server must both support the same hybrid group and negotiate it. If they don't, the connection normally falls back to a classical group without any error.</p>
          <p>Cipher suites are a separate setting. Seeing AES-256 on a connection tells you nothing about how its keys were exchanged.</p>
        </Topic>
        <Topic title="Documented, configured, observed">
          <dl className="space-y-3">
            <Term name="Documented">The provider publicly describes the capability. <strong>This catalog covers only this level.</strong></Term>
            <Term name="Configured">A resource you deployed permits the capability.</Term>
            <Term name="Observed">A real connection negotiated it, as shown by a handshake test.</Term>
          </dl>
          <p>One level never proves the next. To know what your connections use, test them with representative clients at every point where TLS ends.</p>
        </Topic>
        <Topic title="Limitations">
          <BulletList
            items={[
              "Records can lag behind the provider's documentation. Check the linked page before making a decision.",
              '"Not publicly confirmed" means no confirming public source was found. It does not mean unsupported.',
              'Providers do not always label a feature "generally available". Each record explains how its status was chosen.',
              'Only the listed services and connections were reviewed. Government and sovereign clouds are not assessed.',
              'Records were prepared with AI assistance from the cited pages. "Documentation checked" is the day the pages were read. It does not mean a person reviewed the record: each record says separately whether one has.',
              'Providers have different numbers of records here, so counts do not compare or rank them.',
              'News headlines are collected automatically and are not reviewed.',
              'This is not security, legal or compliance advice.',
            ]}
          />
        </Topic>
        <Topic title="Independence">
          <p>This is an independent open-source project. It is not affiliated with, endorsed, certified or supported by any of the companies listed here. Microsoft and Azure are trademarks of the Microsoft group of companies. Amazon Web Services and AWS are trademarks of Amazon.com, Inc. or its affiliates. Google Cloud is a trademark of Google LLC. Cloudflare is a trademark of Cloudflare, Inc. Akamai is a trademark of Akamai Technologies, Inc. Fastly is a trademark of Fastly, Inc. IBM and IBM Cloud are trademarks of International Business Machines Corporation. Oracle is a trademark of Oracle and/or its affiliates. Palo Alto Networks and PAN-OS are trademarks of Palo Alto Networks, Inc. Names are used only to identify the services described.</p>
        </Topic>
        <Topic title="Further reading">
          <ul className="list-disc space-y-1.5 pl-5">
            <li><ExternalLink href="https://techdocs.akamai.com/property-mgr/docs/pqc-client-to-edge">Akamai: Post Quantum Cryptography (PQC) Client to Edge</ExternalLink></li>
            <li><ExternalLink href="https://aws.amazon.com/security/post-quantum-cryptography/">AWS: Post-quantum cryptography</ExternalLink></li>
            <li><ExternalLink href="https://developers.cloudflare.com/ssl/post-quantum-cryptography/">Cloudflare: Post-quantum cryptography</ExternalLink></li>
            <li><ExternalLink href="https://www.fastly.com/documentation/guides/getting-started/hosts/enabling-post-quantum-key-exchange/">Fastly: Enabling post-quantum key exchange for your origins</ExternalLink></li>
            <li><ExternalLink href="https://cloud.google.com/security/resources/post-quantum-cryptography">Google Cloud: Post-quantum cryptography</ExternalLink></li>
            <li><ExternalLink href="https://cloud.ibm.com/docs/key-protect?topic=key-protect-quantum-safe-cryptography-tls-introduction">IBM Cloud: Post quantum cryptography in TLS</ExternalLink></li>
            <li><ExternalLink href="https://learn.microsoft.com/en-us/security/saf/foundations/post-quantum-cryptography-readiness">Microsoft: Plan cryptographic agility and post-quantum readiness</ExternalLink></li>
            <li><ExternalLink href="https://learn.microsoft.com/en-us/security/saf/foundations/tls-1-3">Microsoft: Implement TLS 1.3 with hybrid post-quantum key exchange</ExternalLink></li>
            <li><ExternalLink href="https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/config-post-quantum-crypto.html">Oracle: Configuring Post-Quantum Cryptography</ExternalLink></li>
            <li><ExternalLink href="https://docs.paloaltonetworks.com/network-security/quantum-security/administration/quantum-security-concepts/support-for-quantum-features">Palo Alto Networks: Support for Post-Quantum Features</ExternalLink></li>
          </ul>
        </Topic>
      </div>
    </>
  )
}

export function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-16 gap-y-5 py-12 lg:grid-cols-[22rem_1fr] lg:py-16">
      <SectionTitle>{title}</SectionTitle>
      <div className="max-w-prose space-y-4 text-lg">{children}</div>
    </section>
  )
}

function Term({ name, children }: { name: string; children: ReactNode }) {
  return <div className="grid gap-x-4 sm:grid-cols-[7rem_1fr]"><dt className="font-semibold">{name}</dt><dd>{children}</dd></div>
}
