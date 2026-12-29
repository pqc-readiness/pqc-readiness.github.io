import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import powershellScript from '../../../scripts/Test-PqcEndpoint.ps1?raw'
import { Algorithm, BulletList, CONTAINER, Fold, PageHeader, SectionTitle, Strand } from '../components'
import { OFFERS, OPENSSL_VERSION, SERVERS, command, downloadedCommand, explain, findHandshake, localTools, parseEndpoint, powershellCommand, testEndpoint, type CertificateCheck, type EndpointResult, type LocalTools, type Outcome, type Tool } from '../handshake'

const OUTCOME_LINE = { hybrid: 'supported', classical: 'not_covered', failed: 'failed' } as const satisfies Record<Outcome, string>
const OUTCOME_COLOR: Record<Outcome, string> = { hybrid: 'text-ok', classical: 'text-warn', failed: 'text-ink' }

export function Simulator() {
  const [address, setAddress] = useState('')
  // Undefined while checking, null when this page has no local test server.
  const [tools, setTools] = useState<LocalTools | null>()
  const exchange = useTest('browser')
  // The page cannot read a certificate itself, so OpenSSL adds that half of the answer when it is there.
  const identity = useTest('openssl')
  const endpoint = parseEndpoint(address)
  const invalid = address.trim() !== '' && !endpoint
  const running = Boolean(exchange.state.running)
  const steps = useRef<HTMLHeadingElement>(null)
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let current = true
    void localTools().then((found) => { if (current) setTools(found) })
    return () => { current = false }
  }, [])

  function start() {
    if (tools === null) return (endpoint ? steps : field).current?.focus()
    if (!tools || running) return
    void exchange.run(endpoint)
    if (endpoint && tools.openssl) void identity.run(endpoint)
  }

  return (
    <>
      <PageHeader title="Is this site post-quantum ready?" lead={tools === null ? 'Enter an address, then run one short test on your own computer. This page writes the command for you.' : 'Enter an address. You get two answers: is the key exchange ready for quantum computers, and is the certificate?'}>
        <form noValidate className="mt-8" onSubmit={(event) => { event.preventDefault(); start() }}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-72">
              <Field label="Destination address">
                <input ref={field} className="control min-h-14 text-lg" type="text" inputMode="url" value={address} placeholder="https://example.com" spellCheck={false} autoCapitalize="none" autoComplete="off" maxLength={2048} disabled={running} aria-invalid={invalid} aria-describedby="address-help" onChange={(event) => { setAddress(event.target.value); exchange.reset(); identity.reset() }} />
              </Field>
            </div>
            {tools === null && <button type="submit" className="button button-primary min-h-14 px-7">Show me the test</button>}
            {tools && <button type="submit" className="button button-primary min-h-14 px-7" disabled={running}>{running ? 'Testing…' : 'Test this site'}</button>}
          </div>
          <p id="address-help" className="mt-2 text-sm text-muted">
            {invalid ? 'Enter a host name or https address, with a port if it is not 443.' : tools ? 'Your computer connects to this address directly. Test only sites you are allowed to test.' : 'Stays in this page. It is not sent anywhere.'}
          </p>
        </form>
      </PageHeader>

      <div className={`${CONTAINER} pb-20`}>
        {tools === null && <OwnComputer endpoint={endpoint} invalid={invalid} heading={steps} />}
        <Answer exchange={exchange.state} identity={identity.state} tools={tools} />
        <section aria-labelledby="closer" className="pt-16">
          <SectionTitle id="closer">Look closer</SectionTitle>
          <div className="mt-6 border-t border-line">
            <Fold title="What do the group names mean?" hint="Which ones are post-quantum"><GroupGuide /></Fold>
            {/* A new address starts these again, so an old result never sits beside it. */}
            <Fold title="Check it with OpenSSL" hint="Command and how to read it">{invalid ? <FixAddress /> : <OpenSslSection key={`openssl ${endpoint}`} endpoint={endpoint} tools={tools} />}</Fold>
            <Fold title="Check it with PowerShell on Windows" hint="Full code and command">{invalid ? <FixAddress /> : <PowerShellSection key={`powershell ${endpoint}`} endpoint={endpoint} tools={tools} />}</Fold>
            <Fold title="How far can you trust the result?" hint="Limits of the test">
              <BulletList items={[
                'The test covers one connection from your computer, at one moment. Other regions, servers behind the same name and later hops can differ.',
                'A proxy, firewall or CDN on the way may be the one answering.',
                'A timeout or refused connection says nothing about PQC.',
                'The page and PowerShell tests stop once the server names a group. OpenSSL completes the whole handshake.',
                'The certificate check looks only at signature types. It does not check whether the certificate is valid or trusted.',
                'A server can hold more than one certificate. The test shows the one it chose for this connection.',
                'To check your browser in Microsoft Edge, open the site, press F12, choose Security, select the site under Secure origins and read Key exchange.',
              ]} />
            </Fold>
          </div>
        </section>
        <Simulation />
      </div>
    </>
  )
}

const SCRIPT_FILE = `data:application/octet-stream;charset=utf-8,${encodeURIComponent(powershellScript)}`

/** A published page has nothing that can open a raw connection, so it hands over a test that can. */
function OwnComputer({ endpoint, invalid, heading }: { endpoint: string | null; invalid: boolean; heading: RefObject<HTMLHeadingElement | null> }) {
  const target = endpoint ?? 'example.com:443'
  const windows = downloadedCommand(target)
  const openssl = command(target, 'X25519MLKEM768', true)
  return (
    <section aria-labelledby="own-computer" className="pt-14">
      <h2 id="own-computer" ref={heading} tabIndex={-1} className="scroll-mt-6 text-3xl font-semibold tracking-tight break-words sm:text-4xl">Test {endpoint ? endpoint.replace(/:443$/, '') : 'a site'} from your computer</h2>
      <p className="mt-3 max-w-prose text-muted">A web page cannot see which key exchange a site uses, so the test runs on your side. Pick one. Test only sites you are allowed to test.</p>
      {invalid ? <div className="mt-8"><FixAddress /></div> : (
        <div className="mt-8 grid gap-x-16 gap-y-12 lg:grid-cols-2">
          <div className="min-w-0 border-t-2 border-ink pt-5">
            <h3 className="font-semibold">On Windows, with PowerShell</h3>
            <p className="mt-2">Nothing to install. It checks the key exchange and tells you the result in one sentence.</p>
            <ol className="mt-4 list-decimal space-y-2 pl-5">
              <li><a className="link" href={SCRIPT_FILE} download="Test-PqcEndpoint.ps1">Download the test script</a>. You can read the code below first.</li>
              <li>Open PowerShell and run this. If you saved the script somewhere else, change the path.</li>
            </ol>
            <Terminal>{windows}</Terminal>
            <div className="mt-3"><CopyButton label="Copy Windows command" text={windows} /></div>
          </div>
          <div className="min-w-0 border-t-2 border-ink pt-5">
            <h3 className="font-semibold">On Linux or macOS, with OpenSSL</h3>
            <p className="mt-2">Needs OpenSSL 3.5 or later. It checks one group and also shows the certificate signature.</p>
            <ol className="mt-4 list-decimal space-y-2 pl-5">
              <li>Run this in a terminal.</li>
              <li>Look for "Negotiated TLS1.3 group". A name with MLKEM means the key exchange is ready.</li>
            </ol>
            <Terminal>{openssl}</Terminal>
            <div className="mt-3"><CopyButton label="Copy command" text={openssl} /></div>
          </div>
        </div>
      )}
      <p className="mt-10 max-w-prose text-sm text-muted">Want to test from this page with one click? Run the toolkit on your own computer with <code className="font-mono">python scripts/serve.py</code>. The README explains the setup.</p>
    </section>
  )
}

const FixAddress = () => <p>Correct the address above to see the command.</p>

type TestState = ReturnType<typeof useTest>['state']
interface Half { label: string; color: string; text: string }

const EXCHANGE: Record<EndpointResult['verdict'], Half> = {
  hybrid: { label: 'Ready', color: 'text-ok', text: 'The server selects a hybrid post-quantum group. Traffic recorded today stays protected when your browser or app offers the same group.' },
  no_hybrid: { label: 'Not ready', color: 'text-warn', text: 'The server accepts classical TLS 1.3 but refused all three hybrid groups. Traffic recorded today could be decrypted by a future quantum computer.' },
  inconclusive: { label: 'Not clear', color: 'text-muted', text: '' },
}

function headline(verdict: EndpointResult['verdict'], certificate?: CertificateCheck | null): string {
  if (verdict === 'no_hybrid') return 'The key exchange is not ready'
  if (verdict === 'inconclusive') return 'The test could not tell'
  if (certificate?.overall === 'pqc') return 'Both parts are post-quantum'
  if (certificate?.overall === 'classical') return 'The key exchange is ready. The certificate is not yet.'
  if (certificate?.overall === 'mixed') return 'The key exchange is ready. The certificate is partly there.'
  return 'The key exchange is ready'
}

/** The answer in two halves. Before a test, the same place says what the two halves mean. */
function Answer({ exchange, identity, tools }: { exchange: TestState; identity: TestState; tools: LocalTools | null | undefined }) {
  const { result } = exchange
  const certificate = identity.result?.certificate
  const waiting: Half = { label: 'Checking…', color: 'text-muted', text: '' }
  const first: Half | null = exchange.running ? waiting : result ? { ...EXCHANGE[result.verdict], ...(result.verdict === 'inconclusive' && { text: describe(result, 'browser') }) } : null
  const second: Half | null = !exchange.running && !result ? null
    : identity.running ? waiting
    : certificate ? { ...CERTIFICATE[certificate.overall], label: { pqc: 'Ready', mixed: 'Partly ready', classical: 'Not ready', unknown: 'Not clear' }[certificate.overall] }
    : { label: 'Not checked', color: 'text-muted', text: tools?.openssl ? 'The test could not read a certificate.' : 'This half needs OpenSSL 3.5 or later on your computer.' }

  return (
    <section aria-labelledby="answer" className="pt-14">
      <div role="status">
        {result && <p className="mb-4 flex items-center gap-x-3 font-semibold"><span aria-hidden="true">You</span><Strand state={VERDICTS[result.verdict].line} className={`min-w-0 flex-1 ${VERDICTS[result.verdict].color}`} /><span className="max-w-[60%] truncate">{result.endpoint}</span></p>}
        <h2 id="answer" className="max-w-[24ch] text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {exchange.running ? 'Testing…' : result ? headline(result.verdict, certificate) : 'Two things have to be ready'}
        </h2>
        <div className="mt-8 grid gap-x-16 gap-y-8 md:grid-cols-2">
          <AnswerHalf title="Key exchange" half={first} intro="How both sides agree on a secret key. A post-quantum key exchange stops someone from recording traffic now and decrypting it later." />
          <AnswerHalf title="Certificate" half={second} intro="How the server proves who it is. A post-quantum certificate stops a future quantum computer from impersonating the site." />
        </div>
      </div>
      {exchange.error && <p role="alert" className="mt-6 max-w-prose rounded bg-warn-soft px-4 py-3">{exchange.error}</p>}
      {result && (
        <>
          <p className="mt-8 text-sm text-muted">One connection from your computer, at one moment. Whether the certificate is trusted is not checked.</p>
          <div className="mt-4 border-t border-line">
            <Fold title="See every group and signature" hint="What was offered and what came back">
              <GroupTable result={result} />
              {certificate && <SignatureTable certificate={certificate} />}
              <h4 className="mt-7 font-semibold">Output</h4>
              <Output result={result} tool="browser" />
            </Fold>
          </div>
        </>
      )}
    </section>
  )
}

function AnswerHalf({ title, half, intro }: { title: string; half: Half | null; intro: string }) {
  return (
    <div className="border-t-2 border-ink pt-5">
      <h3 className="font-semibold">{title}</h3>
      {half && <p className={`mt-1 font-display text-3xl font-semibold tracking-tight ${half.color}`}>{half.label}</p>}
      <p className="mt-2 max-w-prose text-lg">{half ? half.text : intro}</p>
    </div>
  )
}

function Simulation() {
  const [groups, setGroups] = useState(OFFERS[0]!.groups)
  const [tls13Only, setTls13Only] = useState(true)
  const [server, setServer] = useState(SERVERS[0]!.id)
  const [shown, setShown] = useState(false)
  const result = findHandshake(server, groups, tls13Only)
  const { outcome, title, detail } = explain(result)
  // A changed choice hides the old result, so it can never sit beside settings it does not belong to.
  const change = (apply: () => void) => { apply(); setShown(false) }

  return (
    <section aria-labelledby="simulation" className="mt-20 border-t border-line pt-14">
      <SectionTitle id="simulation">See how the two sides agree</SectionTitle>
      <p className="mt-3 max-w-prose text-muted">
        Choose what a client and a server support, then run a simulation. This part connects to nothing. It replays results recorded from {OPENSSL_VERSION} on a local test computer, with example servers.
      </p>
      <div className="mt-10 grid gap-x-16 gap-y-10 lg:grid-cols-[24rem_1fr]">
      <form onSubmit={(event) => { event.preventDefault(); setShown(true) }}>
        <div className="grid gap-5">
          <Field label="Client offers">
            <select className="control" value={groups} onChange={(event) => change(() => setGroups(event.target.value))}>
              {OFFERS.map((offer) => <option key={offer.groups} value={offer.groups}>{offer.label}</option>)}
            </select>
          </Field>
          <Field label="Example server supports">
            <select className="control" value={server} onChange={(event) => change(() => setServer(event.target.value))}>
              {SERVERS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
        </div>
        <label className="mt-4 flex min-h-11 w-fit cursor-pointer items-center gap-3">
          <input type="checkbox" className="size-5 accent-accent" checked={tls13Only} onChange={(event) => change(() => setTls13Only(event.target.checked))} />
          <span>Allow TLS 1.3 only (<code className="font-mono text-[0.9em]">-tls1_3</code>)</span>
        </label>
        <button type="submit" className="button button-primary mt-4">Run simulation</button>
      </form>

      <div role="status" className="min-h-72 border-t-2 border-ink pt-6">
        {!shown ? <p className="text-muted">Choose the two sides, then run the simulation to see what they agree on.</p> : (
          <>
            <p aria-hidden="true" className="flex items-center gap-x-3 font-semibold">Client<Strand state={OUTCOME_LINE[outcome]} className={`min-w-0 flex-1 ${OUTCOME_COLOR[outcome]}`} />Server</p>
            <h3 className={`mt-6 text-3xl font-semibold tracking-tight ${OUTCOME_COLOR[outcome]}`}>{title}</h3>
            <p className="mt-2 max-w-prose text-lg">{detail}</p>
            <h4 className="mt-7 font-semibold">Key lines from the recorded output</h4>
            <Terminal>{`$ ${command('localhost:4433', groups, tls13Only)}\n${result.output.join('\n')}`}</Terminal>
          </>
        )}
      </div>
      </div>
    </section>
  )
}

const VERDICTS = {
  hybrid: { line: 'supported', color: 'text-ok', title: 'Hybrid PQC works on this connection' },
  no_hybrid: { line: 'not_covered', color: 'text-warn', title: 'No hybrid PQC on this connection' },
  inconclusive: { line: 'not_verified', color: 'text-muted', title: 'The test could not tell' },
} as const
const RESULTS = { accepted: 'Accepted', refused: 'Refused', no_answer: 'No clear answer' }

function describe({ verdict, hybrid, classical }: EndpointResult, tool: Tool): string {
  if (verdict === 'hybrid') return `The endpoint ${tool === 'openssl' ? 'accepted' : 'selected'} ${hybrid.filter((item) => item.result === 'accepted').map((item) => item.groups).join(' and ')}. A client that offers the same group can use it.`
  if (verdict === 'no_hybrid') return `The endpoint accepted a classical TLS 1.3 connection but refused all ${hybrid.length} hybrid groups tested.`
  if (classical.result === 'accepted') return 'Classical TLS 1.3 works, but at least one hybrid attempt ended without a clear refusal. A device on the network path can cause this.'
  if (classical.result === 'refused') return 'The endpoint refused classical TLS 1.3 too, so this says nothing about hybrid PQC. It may not support TLS 1.3, or may not recognize the host name.'
  return `${classical.output[0]} Check the address and your network, then try again.`
}

const TESTED_GROUPS = [
  { names: ['X25519MLKEM768'], pqc: true, text: 'Combines X25519 with ML-KEM-768. It is widely used for browser traffic.' },
  { names: ['SecP256r1MLKEM768'], pqc: true, text: 'Combines P-256 with ML-KEM-768, for environments that need a NIST curve.' },
  { names: ['SecP384r1MLKEM1024'], pqc: true, text: 'Combines P-384 with ML-KEM-1024, the strongest of the three.' },
  { names: ['X25519', 'P-256', 'P-384'], pqc: false, text: 'Elliptic curves only, with no post-quantum part. The test uses them to check that ordinary TLS 1.3 works.' },
]

function GroupGuide() {
  return (
    <>
      <p className="max-w-prose text-muted">The test checks key exchange groups, which decide how the two sides agree on a secret key. ML-KEM is the post-quantum part, so look for MLKEM in the name.</p>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {TESTED_GROUPS.map(({ names, pqc, text }) => (
          <li key={names[0]} className="grid gap-x-6 gap-y-1.5 py-3.5 sm:grid-cols-[13rem_1fr]">
            <span className="flex flex-wrap content-start gap-2">{names.map((name) => <Algorithm key={name} name={name} />)}</span>
            <span><strong className={`font-semibold ${pqc ? 'text-ok' : 'text-warn'}`}>{pqc ? 'Yes, hybrid PQC.' : 'No, classical only.'}</strong> {text}</span>
          </li>
        ))}
      </ul>
      <h4 className="mt-6 font-semibold">What about the cipher?</h4>
      <p className="mt-1.5 max-w-prose">
        A cipher suite such as <Algorithm name="TLS_AES_256_GCM_SHA384" /> encrypts the data after the key is agreed. TLS 1.3 uses the same cipher suites with classical and hybrid groups, so seeing AES-256 does not tell you whether the key exchange was post-quantum.
      </p>
    </>
  )
}

function useTest(tool: Tool) {
  const [state, setState] = useState<{ running?: boolean; error?: string; result?: EndpointResult }>({})
  async function run(endpoint: string | null) {
    if (state.running) return
    if (!endpoint) return setState({ error: 'Enter a host name or https address, such as example.com.' })
    setState({ running: true })
    try {
      setState({ result: await testEndpoint(endpoint, tool) })
    } catch (reason) {
      setState({ error: reason instanceof Error && reason.message !== 'Failed to fetch' ? reason.message : 'The local test server did not answer. Check that it is still running.' })
    }
  }
  return { state, run, reset: () => setState({}) }
}

function TestOutcome({ state, tool }: { state: ReturnType<typeof useTest>['state']; tool: Tool }) {
  return (
    <>
      <div role="status">
        {state.running && <p className="mt-6 text-muted">Testing. This usually takes a few seconds, or longer if the server does not answer.</p>}
        {state.result && <Result result={state.result} tool={tool} />}
      </div>
      {state.error && <p role="alert" className="mt-6 max-w-prose rounded bg-warn-soft px-4 py-3">{state.error}</p>}
    </>
  )
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('Copied.')
    } catch {
      setCopied('Copying is blocked. Select the text and copy it.')
    }
  }
  return (
    <span className="flex flex-wrap items-center gap-4">
      <button type="button" className="button" onClick={() => void copy()}>{label}</button>
      <span role="status" className="text-sm text-muted">{copied}</span>
    </span>
  )
}

interface ToolProps { endpoint: string | null; tools: LocalTools | null | undefined }

function OpenSslSection({ endpoint, tools }: ToolProps) {
  const { state, run } = useTest('openssl')
  const line = command(endpoint ?? 'example.com:443', 'X25519MLKEM768', true)
  return (
    <>
      <p className="max-w-prose text-muted">Completes a real handshake that offers only <Algorithm name="X25519MLKEM768" />. It needs OpenSSL 3.5 or later. Check with <Algorithm name="openssl version" />.</p>
      <Terminal>{line}</Terminal>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <CopyButton label="Copy OpenSSL command" text={line} />
        {tools?.openssl && <button type="button" className="button" disabled={state.running} onClick={() => void run(endpoint)}>Run with OpenSSL</button>}
      </div>
      {tools?.openssl && <p className="mt-2 text-sm text-muted">The button uses {tools.openssl} on this computer and tests all three hybrid groups and the certificate signatures.</p>}
      <TestOutcome state={state} tool="openssl" />
      <h4 className="mt-6 mb-2 font-semibold">How to read the output</h4>
      <BulletList items={[
        '"Negotiated TLS1.3 group" followed by a name with MLKEM means hybrid PQC was used.',
        '"Peer signature type" shows how the server proved its identity. A name with mldsa is post-quantum. Names with rsa or ecdsa are classical.',
        '"alert handshake failure" can mean that the server does not support this group. Try the other two.',
        '"Error with command" or "Call to SSL_CONF_cmd" means OpenSSL is older than 3.5. It never reached the server.',
        'If the command waits after connecting, press Ctrl+C.',
      ]} />
    </>
  )
}

function PowerShellSection({ endpoint, tools }: ToolProps) {
  const { state, run } = useTest('powershell')
  const line = powershellCommand(endpoint ?? 'example.com:443')
  return (
    <>
      <p className="max-w-prose text-muted">
        Needs only Windows. Tools such as Invoke-WebRequest and curl can show TLS 1.3 but not the key exchange group, so this script asks the server itself. It changes no settings.
      </p>
      <h4 className="mt-6 font-semibold">1. Save this code as Test-PqcEndpoint.ps1</h4>
      <pre tabIndex={0} role="region" aria-label="PowerShell code" className="mt-3 max-h-[32rem] overflow-auto rounded bg-band p-5 font-mono text-sm leading-relaxed text-band-ink">{powershellScript}</pre>
      <div className="mt-3"><CopyButton label="Copy PowerShell code" text={powershellScript} /></div>
      <h4 className="mt-8 font-semibold">2. Open PowerShell in the same folder and run it</h4>
      <Terminal>{line}</Terminal>
      <p className="mt-2 max-w-prose text-sm text-muted">ExecutionPolicy Bypass applies to this one run only. Read the code before you use it.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <CopyButton label="Copy PowerShell command" text={line} />
        {tools?.powershell && <button type="button" className="button" disabled={state.running} onClick={() => void run(endpoint)}>Run with PowerShell</button>}
      </div>
      <TestOutcome state={state} tool="powershell" />
    </>
  )
}

const CERTIFICATE = {
  pqc: { label: 'Post-quantum', color: 'text-ok', text: 'Every signature that proves the identity of this server uses a post-quantum algorithm.' },
  mixed: { label: 'Partly post-quantum', color: 'text-warn', text: 'Some of the signatures that prove the identity of this server are post-quantum and some are classical.' },
  classical: { label: 'Classical', color: 'text-warn', text: 'The server proves its identity with classical signatures. A future quantum computer could forge them to impersonate the server.' },
  unknown: { label: 'Not clear', color: 'text-muted', text: 'The certificate uses a signature that this test does not recognize.' },
} as const
const KIND = { pqc: 'Post-quantum', classical: 'Classical', unknown: 'Not recognized' }
const ROLE = { site: 'Site certificate', intermediate: 'Intermediate certificate', root: 'Root certificate (not counted)' }

function SignatureTable({ certificate }: { certificate: CertificateCheck }) {
  const rows = [
    { name: 'Handshake signature', signature: certificate.handshake, kind: certificate.handshake_kind },
    ...certificate.certificates.map(({ role, signature, kind }) => ({ name: ROLE[role], signature, kind })),
  ]
  return (
    <table className="mt-7 w-full text-left">
      <caption className="mb-1 text-left font-semibold">Signatures the server used</caption>
      <thead className="border-b border-line text-sm text-muted"><tr><th scope="col" className="py-2 pr-4 font-medium">Where</th><th scope="col" className="py-2 font-medium">Signature</th></tr></thead>
      <tbody className="divide-y divide-line border-b border-line">
        {rows.map(({ name, signature, kind }, index) => (
          <tr key={index} className="align-top">
            <th scope="row" className="py-3 pr-4 font-normal">{name}</th>
            <td className="py-3"><span className="font-semibold">{KIND[kind]}</span> <Algorithm name={signature} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function CertificateResult({ certificate, hybrid }: { certificate: CertificateCheck; hybrid: boolean }) {
  const { label, color, text } = CERTIFICATE[certificate.overall]
  return (
    <div className="mt-8">
      <h5 className="text-lg font-semibold tracking-tight">Is this connection fully post-quantum?</h5>
      <p className="mt-1.5">{hybrid && certificate.overall === 'pqc' ? 'Yes. Both parts are.' : certificate.overall === 'unknown' ? 'The test could not tell.' : 'No. Both parts would have to be.'}</p>
      <dl className="mt-3 divide-y divide-line border-y border-line">
        <div className="grid gap-x-6 py-3 sm:grid-cols-[13rem_1fr]">
          <dt>Key exchange</dt>
          <dd className={`font-semibold ${hybrid ? 'text-ok' : 'text-warn'}`}>{hybrid ? 'Hybrid PQC' : 'Classical'}</dd>
        </div>
        <div className="grid gap-x-6 py-3 sm:grid-cols-[13rem_1fr]">
          <dt>Certificate</dt>
          <dd><strong className={`font-semibold ${color}`}>{label}</strong><span className="mt-1 block max-w-prose">{text}</span></dd>
        </div>
      </dl>
      <SignatureTable certificate={certificate} />
    </div>
  )
}

function GroupTable({ result }: { result: EndpointResult }) {
  return (
    <table className="mt-6 w-full text-left">
      <thead className="border-b border-line text-sm text-muted"><tr><th scope="col" className="py-2 pr-4 font-medium">Client offered</th><th scope="col" className="py-2 font-medium">Endpoint</th></tr></thead>
      <tbody className="divide-y divide-line border-b border-line">
        {[...result.hybrid, result.classical].map((probe) => (
          <tr key={probe.groups} className="align-top">
            <th scope="row" className="py-3 pr-4 font-normal">{probe === result.classical ? 'Classical groups' : <Algorithm name={probe.groups} />}</th>
            <td className="py-3">
              <strong className={`font-semibold ${probe.result === 'accepted' ? 'text-ok' : ''}`}>{RESULTS[probe.result]}</strong>
              {probe === result.classical && probe.group && <span className="text-muted"> ({probe.group})</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Output({ result, tool }: { result: EndpointResult; tool: Tool }) {
  return <Terminal>{[...result.hybrid, result.classical].map((probe) => `${tool === 'openssl' ? command(result.endpoint, probe.groups, true) : `Offered ${probe.groups}`}\n${probe.output.join('\n')}`).join('\n\n')}</Terminal>
}

function Result({ result, tool }: { result: EndpointResult; tool: Tool }) {
  const { line, color, title } = VERDICTS[result.verdict]
  const { windows } = result
  return (
    <div className="mt-8 border-t-2 border-ink pt-6">
      <p aria-hidden="true" className="flex items-center gap-x-3 font-semibold">You<Strand state={line} className={`min-w-0 flex-1 ${color}`} /><span className="max-w-[60%] truncate">{result.endpoint}</span></p>
      <h4 className={`mt-6 text-2xl font-semibold tracking-tight ${color}`}>{tool !== 'openssl' && result.verdict === 'hybrid' ? 'This endpoint selects hybrid PQC' : title}</h4>
      <p className="sr-only">Tested {result.endpoint}</p>
      <p className="mt-2 max-w-prose text-lg">{describe(result, tool)}</p>
      <GroupTable result={result} />
      {tool !== 'openssl' && result.verdict === 'hybrid' && <p className="mt-4 max-w-prose text-muted">This covers key exchange only. To check the certificate too, use OpenSSL.</p>}
      {result.certificate && result.verdict !== 'inconclusive' && <CertificateResult certificate={result.certificate} hybrid={result.verdict === 'hybrid'} />}
      {windows && (
        <div className="mt-6 max-w-prose">
          <h5 className="font-semibold">What Windows offers on this computer</h5>
          <p className="mt-1.5 flex flex-wrap gap-2">{windows.groups.map((group) => <Algorithm key={group} name={group} />)}</p>
          <p className="mt-2 text-muted">
            {windows.hybrid
              ? 'A hybrid group is turned on. Apps that use Windows TLS can use it when the server supports the same group.'
              : 'No hybrid group is turned on, so apps that use Windows TLS connect with classical key exchange, even to a server that supports hybrid PQC. Edge and other browsers can differ.'}
          </p>
          <a className="link mt-1 inline-flex min-h-11 items-center" href="https://learn.microsoft.com/windows/win32/secauthn/tls-supported-groups-in-windows-11-24h2-and-later" target="_blank" rel="noreferrer">Read how Windows handles hybrid groups<span className="sr-only"> (opens in a new tab)</span></a>
        </div>
      )}
      <details className="mt-4">
        <summary className="link min-h-11 cursor-pointer py-2.5">Show output</summary>
        <Output result={result} tool={tool} />
      </details>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  )
}

function Terminal({ children }: { children: string }) {
  return <pre className="mt-3 rounded bg-band p-5 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap text-band-ink">{children}</pre>
}
