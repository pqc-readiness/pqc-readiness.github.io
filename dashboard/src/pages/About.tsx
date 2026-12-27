import type { ReactNode } from 'react'
import { BulletList, ExternalLink, PageTitle } from '../components'

export function About() {
  return (
    <>
      <PageTitle>About this toolkit</PageTitle>
      <div className="max-w-prose">
        <Topic title="What is post-quantum cryptography?">
          <p>Much of today's key exchange and digital signing relies on math that a large quantum computer could solve. Post-quantum cryptography (PQC) uses algorithms designed to resist both classical and quantum attacks.</p>
          <p>Encrypted traffic recorded today could be decrypted later if its key exchange is broken. That makes key exchange an early priority for data that must stay confidential for years.</p>
        </Topic>
        <Topic title="What is hybrid key exchange?">
          <p>A hybrid exchange combines a classical method, such as X25519, with a post-quantum one, such as ML-KEM. The session keys depend on both, so the connection stays protected as long as either one holds.</p>
          <p>It protects the keys for a session. It does not make certificates or signatures post-quantum.</p>
        </Topic>
        <Topic title="Why TLS 1.3 is not enough">
          <p>Hybrid key exchange needs TLS 1.3, but TLS 1.3 does not guarantee it. Client and server must both support the same hybrid group and negotiate it. If they don't, the connection normally falls back to a classical group without any error.</p>
          <p>Cipher suites are a separate setting. Seeing AES-256 on a connection tells you nothing about how its keys were exchanged.</p>
        </Topic>
        <Topic title="Documented, configured, verified">
          <dl className="space-y-3">
            <Term name="Documented">Microsoft publicly describes the capability. <strong>This catalog covers only this level.</strong></Term>
            <Term name="Configured">A resource you deployed permits the capability.</Term>
            <Term name="Verified">A real connection negotiated it, as shown by a handshake test.</Term>
          </dl>
          <p>One level never proves the next. To know what your connections use, test them with representative clients at every point where TLS ends.</p>
        </Topic>
        <Topic title="Limitations">
          <BulletList
            items={[
              'Records can lag behind Microsoft documentation. Check the linked page before making a decision.',
              '"Not publicly confirmed" means no confirming public source was found. It does not mean unsupported.',
              'Microsoft does not always label a feature "generally available". Each record explains how its status was chosen.',
              'Only the listed services and connections were reviewed. Sovereign clouds are not assessed.',
              'Initial records were prepared with AI assistance from the cited pages and are awaiting maintainer review.',
              'This is not security, legal or compliance advice.',
            ]}
          />
        </Topic>
        <Topic title="Independence">
          <p>This is an independent open-source project. It is not affiliated with, endorsed, certified or supported by Microsoft. Microsoft and Azure are trademarks of the Microsoft group of companies and are used here only to identify the services described.</p>
        </Topic>
        <Topic title="Further reading">
          <ul className="list-disc space-y-1.5 pl-5">
            <li><ExternalLink href="https://learn.microsoft.com/en-us/security/saf/foundations/post-quantum-cryptography-readiness">Plan cryptographic agility and post-quantum readiness</ExternalLink></li>
            <li><ExternalLink href="https://learn.microsoft.com/en-us/security/saf/foundations/tls-1-3">Implement TLS 1.3 with hybrid post-quantum key exchange</ExternalLink></li>
          </ul>
        </Topic>
      </div>
    </>
  )
}

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-10 space-y-3"><h2 className="text-2xl font-semibold tracking-tight">{title}</h2>{children}</section>
}

function Term({ name, children }: { name: string; children: ReactNode }) {
  return <div className="grid gap-x-4 sm:grid-cols-[7rem_1fr]"><dt className="font-semibold">{name}</dt><dd>{children}</dd></div>
}
