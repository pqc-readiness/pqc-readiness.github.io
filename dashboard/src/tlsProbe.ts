// A TLS 1.3 group test written in JavaScript. It builds the first handshake message, reads the first answer and
// decides what they mean. A page cannot open a raw network connection, so scripts/serve.py carries the bytes.
//
// Each message offers one group and no key. A TLS 1.3 server that supports the group must name it in a
// HelloRetryRequest (RFC 8446, section 4.1.4). The handshake stops there.

import type { EndpointResult, Probe } from './handshake'

const HYBRID = [
  { groups: 'X25519MLKEM768', ids: [0x11ec] },
  { groups: 'SecP256r1MLKEM768', ids: [0x11eb] },
  { groups: 'SecP384r1MLKEM1024', ids: [0x11ed] },
]
const CLASSICAL = { groups: 'X25519:P-256:P-384', ids: [0x001d, 0x0017, 0x0018] }
type Offer = typeof CLASSICAL
const NAMES: Record<number, string> = { 0x11ec: 'X25519MLKEM768', 0x11eb: 'SecP256r1MLKEM768', 0x11ed: 'SecP384r1MLKEM1024', 0x001d: 'X25519', 0x0017: 'P-256', 0x0018: 'P-384' }
/** The fixed random value that marks a ServerHello as a HelloRetryRequest. */
const RETRY_RANDOM = 'cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c'

const uint16 = (value: number) => [value >> 8, value & 255]
const withLength = (data: number[]) => [...uint16(data.length), ...data]
const extension = (type: number, data: number[]) => [...uint16(type), ...withLength(data)]
const toHex = (bytes: Iterable<number>) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16))

export function clientHello(host: string, ids: number[]): string {
  const random = [...crypto.getRandomValues(new Uint8Array(64))]
  const extensions = [
    // An IP address must not be sent as a server name.
    ...(/^[\d.]+$/.test(host) ? [] : extension(0, withLength([0, ...withLength([...new TextEncoder().encode(host)])]))),
    ...extension(10, withLength(ids.flatMap(uint16))),
    ...extension(13, withLength([9, 4, 9, 5, 9, 6, 4, 3, 5, 3, 6, 3, 8, 4, 8, 5, 8, 6, 4, 1, 5, 1, 6, 1])), // ML-DSA first: a server with only a post-quantum certificate refuses clients that do not list it
    ...extension(43, [2, 3, 4]), // TLS 1.3 only
    ...extension(51, [0, 0]), // No key, so the server has to name a group
  ]
  const body = [3, 3, ...random.slice(0, 32), 32, ...random.slice(32), 0, 6, 0x13, 1, 0x13, 2, 0x13, 3, 1, 0, ...withLength(extensions)]
  const message = [1, 0, ...withLength(body)]
  return toHex([22, 3, 1, ...withLength(message)])
}

/** The group named in a HelloRetryRequest, or null for anything else. */
function selectedGroup(data: Uint8Array, ids: number[]): number | null {
  if (data.length < 44 || data[0] !== 2 || toHex(data.slice(6, 38)) !== RETRY_RANDOM) return null
  const at = (position: number) => (data[position] ?? 0) * 256 + (data[position + 1] ?? 0)
  let position = 39 + data[38]! + 3
  const end = Math.min(data.length, position + 2 + at(position))
  position += 2
  let version = 0
  let group = 0
  while (position + 6 <= end) {
    const length = at(position + 2)
    if (length === 2 && at(position) === 43) version = at(position + 4)
    if (length === 2 && at(position) === 51) group = at(position + 4)
    position += 4 + length
  }
  return version === 0x0304 && ids.includes(group) ? group : null
}

/** Read the first TLS record of an answer. */
export function readAnswer(hex: string, { groups, ids }: Offer): Probe {
  const record = fromHex(hex)
  const data = record.slice(5)
  if (record[0] === 22) {
    const group = selectedGroup(data, ids)
    if (group !== null) return { groups, result: 'accepted', group: NAMES[group]!, output: [`Server selected group: ${NAMES[group]}`] }
  }
  if (record[0] === 21 && data.length === 2) {
    // Only handshake_failure (40) and protocol_version (70) are a plain "no".
    return { groups, result: data[1] === 40 || data[1] === 70 ? 'refused' : 'no_answer', group: null, output: [`Server sent TLS alert ${data[1]}`] }
  }
  return { groups, result: 'no_answer', group: null, output: [record.length ? 'The server sent an answer that this test does not understand.' : 'Connected, but no clear TLS answer came back.'] }
}

type Relay = (hello: string) => Promise<{ reached: boolean; answer: string }>

export async function testInBrowser(endpoint: string, relay: Relay): Promise<EndpointResult> {
  const host = endpoint.slice(0, endpoint.lastIndexOf(':'))
  const offer = async (choice: Offer): Promise<Probe & { reached: boolean }> => {
    const { reached, answer } = await relay(clientHello(host, choice.ids))
    if (reached) return { ...readAnswer(answer, choice), reached }
    return { groups: choice.groups, result: 'no_answer', group: null, output: ['Could not find or connect to this host and port.'], reached }
  }
  // Classical first: when the host cannot be reached, there is no point in three more attempts.
  const { reached, ...classical } = await offer(CLASSICAL)
  const hybrid = reached
    ? await Promise.all(HYBRID.map(async (choice) => { const { reached: _, ...probe } = await offer(choice); return probe }))
    : HYBRID.map(({ groups }) => ({ ...classical, groups }))
  const verdict = hybrid.some(({ result }) => result === 'accepted') ? 'hybrid'
    : classical.result === 'accepted' && hybrid.every(({ result }) => result === 'refused') ? 'no_hybrid'
    : 'inconclusive'
  return { endpoint, verdict, hybrid, classical }
}
