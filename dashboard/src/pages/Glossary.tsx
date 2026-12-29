import type { ReactNode } from 'react'
import { CONTAINER, ExternalLink, PageHeader } from '../components'

const TERMS: [string, ReactNode][] = [
  ['Cipher suite', 'The algorithms that encrypt and authenticate data in a TLS connection. In TLS 1.3 it says nothing about how the keys were exchanged.'],
  ['Digital signature', 'Proof that data, such as a certificate or a handshake, comes from the holder of a private key. Post-quantum key exchange does not make signatures post-quantum.'],
  ['Edge', "The provider's servers closest to the client, where a content delivery network or proxy ends the client's connection."],
  ['Fallback', 'What happens when one side does not support hybrid key exchange. Usually the connection continues with a classical group and shows no error.'],
  ['Group', 'The key exchange method that a TLS client and server agree on, such as X25519 or X25519MLKEM768. Also called a named group or, in older text, a curve.'],
  ['Harvest now, decrypt later', 'Recording encrypted traffic today to decrypt it once a large quantum computer exists. It is the main reason to update key exchange first.'],
  ['Hybrid key exchange', 'A classical and a post-quantum key exchange used together. The connection stays protected as long as either one holds.'],
  ['IKEv2', 'The protocol that agrees on keys for IPsec tunnels, used by site-to-site VPNs.'],
  ['ML-DSA', <>A post-quantum signature algorithm, standardized by NIST as <ExternalLink href="https://csrc.nist.gov/pubs/fips/204/final">FIPS 204</ExternalLink>.</>],
  ['ML-KEM', <>A post-quantum method for agreeing on a key, standardized by NIST as <ExternalLink href="https://csrc.nist.gov/pubs/fips/203/final">FIPS 203</ExternalLink>. Its sizes are ML-KEM-512, 768 and 1024.</>],
  ['Origin', 'Your own server or service behind a proxy or content delivery network. The connection to it is separate from the client connection.'],
  ['PQC', 'Post-quantum cryptography: algorithms that run on ordinary computers and are designed to resist attacks by quantum computers.'],
  ['SecP256r1MLKEM768, SecP384r1MLKEM1024', 'Hybrid TLS 1.3 groups that combine ML-KEM with the NIST curves P-256 and P-384.'],
  ['SLH-DSA', <>A post-quantum signature algorithm based on hash functions, standardized by NIST as <ExternalLink href="https://csrc.nist.gov/pubs/fips/205/final">FIPS 205</ExternalLink>.</>],
  ['TLS 1.3', 'The TLS version that hybrid key exchange needs. Using it does not mean that hybrid key exchange is on.'],
  ['X25519MLKEM768', 'The most common hybrid TLS 1.3 group in this catalog. It combines X25519 with ML-KEM-768.'],
]

export function Glossary() {
  return (
    <>
      <PageHeader title="Glossary" lead="The terms used in this catalog, in plain words." />
      <dl className={`${CONTAINER} pb-20`}>
        {TERMS.map(([term, meaning]) => (
          <div key={term} className="grid gap-x-16 gap-y-1 border-b border-line py-6 lg:grid-cols-[22rem_1fr]">
            <dt className="text-lg font-semibold">{term}</dt>
            <dd className="max-w-prose">{meaning}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
