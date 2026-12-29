import { testInBrowser } from './tlsProbe'
import recorded from './handshakes.json'

// Results recorded by scripts/record_handshakes.py from real OpenSSL runs. Nothing here predicts an outcome.
export interface Handshake { server: string; groups: string; tls13_only: boolean; protocol: string | null; group: string | null; output: string[] }

export const OPENSSL_VERSION = recorded.openssl_version
export const HANDSHAKES: Handshake[] = recorded.handshakes

export const OFFERS = [
  { groups: 'X25519MLKEM768', label: 'X25519MLKEM768 only' },
  { groups: 'SecP256r1MLKEM768', label: 'SecP256r1MLKEM768 only' },
  { groups: 'SecP384r1MLKEM1024', label: 'SecP384r1MLKEM1024 only' },
  { groups: 'X25519MLKEM768:X25519', label: 'X25519MLKEM768, then classical X25519' },
  { groups: 'X25519', label: 'Classical X25519 only' },
]

export const SERVERS = [
  { id: 'hybrid_and_classical', label: 'TLS 1.3 with X25519MLKEM768 and X25519' },
  { id: 'classical_only', label: 'Classical X25519 only' },
  { id: 'hybrid_only', label: 'TLS 1.3 with X25519MLKEM768 only' },
  { id: 'tls12_only', label: 'TLS 1.2 with classical X25519' },
]

export const isHybrid = (group: string) => group.includes('MLKEM')

export function findHandshake(server: string, groups: string, tls13Only: boolean): Handshake {
  const result = HANDSHAKES.find((item) => item.server === server && item.groups === groups && item.tls13_only === tls13Only)
  if (!result) throw new Error(`No recorded handshake for ${server} and ${groups}.`)
  return result
}

export type Outcome = 'hybrid' | 'classical' | 'failed'

export function explain({ groups, protocol, group, output }: Handshake): { outcome: Outcome; title: string; detail: string } {
  if (group && isHybrid(group)) return { outcome: 'hybrid', title: 'Hybrid key exchange negotiated', detail: `Both sides support ${group}, so this connection used it.` }
  if (protocol === 'TLSv1.2') {
    return {
      outcome: 'classical',
      title: 'Connected without hybrid PQC',
      detail: isHybrid(groups)
        ? 'The connection fell back to TLS 1.2, where these hybrid groups do not exist. Without -tls1_3, a successful connection does not show that hybrid PQC was used.'
        : 'The connection used TLS 1.2 and a classical key exchange.',
    }
  }
  if (group) {
    return {
      outcome: 'classical',
      title: 'Connected without hybrid PQC',
      detail: isHybrid(groups) ? `The server does not support the hybrid group, so both sides used classical ${group}. The connection still succeeds, so check the group and not just the result.` : `The client offered only classical ${group}, so hybrid PQC was never possible, whatever the server supports.`,
    }
  }
  return {
    outcome: 'failed',
    title: 'Handshake failed',
    detail: output.some((line) => line.includes('protocol version')) ? 'The client allowed only TLS 1.3 and the server does not support it.' : 'The server supports none of the groups the client offered. It may still support a different hybrid group.',
  }
}

const LABEL = '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
const ENDPOINT = new RegExp(`^(${LABEL}(\\.${LABEL})*)(?::(\\d{1,5}))?$`, 'i')

/** A host, "host:port" or https address as "host:port". Null for anything else, so no other text can reach the command. */
export function parseEndpoint(text: string): string | null {
  const match = text.trim().replace(/^https:\/\/([^/?#]*).*$/i, '$1').match(ENDPOINT)
  const host = match?.[1]
  const port = Number(match?.[5] ?? 443)
  return host && host.length <= 253 && port >= 1 && port <= 65535 ? `${host}:${port}` : null
}

export const command = (endpoint: string, groups: string, tls13Only: boolean) => `openssl s_client -connect ${endpoint}${tls13Only ? ' -tls1_3' : ''} -groups ${groups}`

// The endpoint test works only when scripts/serve.py serves this page. A static host has nothing to run it.

export interface Probe { groups: string; result: 'accepted' | 'refused' | 'no_answer'; group: string | null; output: string[] }
export type SignatureKind = 'pqc' | 'classical' | 'unknown'
export interface CertificateCheck {
  overall: SignatureKind | 'mixed'
  /** How the server signed this handshake with the key in its certificate. */
  handshake: string
  handshake_kind: SignatureKind
  certificates: { role: 'site' | 'intermediate' | 'root'; key: string; signature: string; kind: SignatureKind }[]
}
export interface EndpointResult {
  endpoint: string
  verdict: 'hybrid' | 'no_hybrid' | 'inconclusive'
  hybrid: Probe[]
  classical: Probe
  /** The groups Windows itself offers. Only the PowerShell test reports them. */
  windows?: { groups: string[]; hybrid: boolean } | null
  /** Only the OpenSSL test gets as far as the certificate. */
  certificate?: CertificateCheck | null
}
export type Tool = 'browser' | 'openssl' | 'powershell'
export interface LocalTools { openssl: string | null; powershell: boolean }

/** The tools the local test server can run, or null when there is no local server. */
export async function localTools(): Promise<LocalTools | null> {
  if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) return null
  try {
    const status = (await (await fetch('/api/status')).json()) as Partial<LocalTools>
    return typeof status.powershell === 'boolean' ? { openssl: status.openssl ?? null, powershell: status.powershell } : null
  } catch {
    return null
  }
}

/** The command that runs the script shown on the page, from the folder where the user saved it. */
export const powershellCommand = (endpoint: string) => `powershell -ExecutionPolicy Bypass -File .\\Test-PqcEndpoint.ps1 ${endpoint}`
/** For the script as a browser saves it. PowerShell fills in $HOME. */
export const downloadedCommand = (endpoint: string) => `powershell -ExecutionPolicy Bypass -File "$HOME\\Downloads\\Test-PqcEndpoint.ps1" ${endpoint}`

async function post<T>(path: string, data: object): Promise<T> {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-PQC-Test': '1' }, body: JSON.stringify(data) })
  const body = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? 'The test did not run.')
  return body
}

export const testEndpoint = (endpoint: string, tool: Tool): Promise<EndpointResult> =>
  tool === 'browser'
    ? testInBrowser(endpoint, (hello) => post('/api/relay', { endpoint, hello }))
    : post('/api/test', { endpoint, tool })
