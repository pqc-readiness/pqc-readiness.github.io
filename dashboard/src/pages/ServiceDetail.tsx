import { useEffect, type ReactNode } from 'react'
import { EVIDENCE_LABELS, REVIEW_DAYS, STATUS_HELP, TYPE_LABELS, flagOf, flagsOf, formatDate, humanize, hybridCapability, isCheckDue, minimumVersions } from '../catalog'
import { Algorithm, Badge, BulletList, CONTAINER, ConnectionPath, ConnectionRows, CopyButton, CopyLink, ExternalLink, PageHeader, PlainScope, ReviewState, SectionTitle, scopeRows } from '../components'
import { editUrl, issueUrl, reportUrl, repositoryUrl, reviewUrl } from '../repository'
import type { Capability, History, Policy, ServiceRecord } from '../types'
import { EventList, Unavailable } from './Changes'
import { compareHref } from './Compare'

const RELEVANCE = {
  hybrid_pqc: null,
  quantum_resistant: 'Separate from hybrid key exchange. It does not protect the network connection.',
  prerequisite: 'Needed for hybrid key exchange, but not evidence of it.',
  none: 'Recorded for context. The documentation makes no post-quantum claim about it.',
}

const relevanceOf = (cap: Capability) =>
  cap.pqc_relevance === 'quantum_resistant' && cap.type === 'key_exchange' ? 'Documented as quantum-resistant, but it is not hybrid key exchange.' : RELEVANCE[cap.pqc_relevance]

/** A section, capability, connection or source of one record, as an address that can be shared. */
export const recordHref = (id: string, part?: string) => `#/services/${id}${part ? `/${part}` : ''}`

export function ServiceDetail({ record, provider, part, history }: { record: ServiceRecord; provider: string; part?: string; history?: History | null }) {
  const { service, configuration, verification } = record
  const hybrid = hybridCapability(record)
  const others = record.capabilities.filter((cap) => cap !== hybrid)
  const rows = scopeRows(hybrid)
  const covered = rows.filter(({ state }) => state === 'supported')
  const uncovered = rows.filter(({ state }) => state !== 'supported')
  const limits = [...new Set([...configuration.prerequisites, ...hybrid.requirements])]
  const repo = repositoryUrl()
  // Set only when the monitor's open findings were read. Otherwise the page says nothing about them.
  const pageChanges = new Map(history?.documentation_changes?.map((item) => [item.url, item]))
  const changedPages = record.evidence.filter(({ url }) => pageChanges.has(url))
  const connectionHref = (connection: string) => recordHref(service.id, `connection-${connection}`)
  const contents = [
    { id: 'documented', title: 'What is documented' },
    { id: 'connections', title: 'Connections' },
    { id: 'configuration', title: 'Configuration' },
    { id: 'limits', title: 'Prerequisites and limits' },
    ...(others.length ? [{ id: 'related', title: 'Related capabilities' }] : []),
    { id: 'evidence', title: 'Official documentation' },
    { id: 'review', title: 'Review' },
    { id: 'changes', title: 'Changes' },
  ]

  // A shared link can point at one part of the page. Open what hides it, then go there.
  useEffect(() => {
    if (part) jumpTo(part)
  }, [part])

  return (
    <>
      <PageHeader
        title={service.name}
        lead={service.summary}
        before={<nav aria-label="Breadcrumb" className="mb-3 print:hidden"><a className="link inline-flex min-h-11 items-center" href="#/services">All services</a></nav>}
      >
      <dl className="mt-9 flex flex-wrap gap-x-12 gap-y-5 border-t border-line pt-6">
        <Fact term="Hybrid PQC">
          <span className="flex flex-wrap gap-x-5 gap-y-2"><Badge kind={hybrid.status} />{flagsOf(record).map((flag) => <Badge key={flag} kind={flag} />)}</span>
        </Fact>
        {configuration.customer_action_required !== null && <Fact term="Action needed from you">{configuration.customer_action_required ? 'Yes' : 'No'}</Fact>}
        <Fact term="Provider">{provider}</Fact>
        <Fact term="Documentation checked">{formatDate(record.derived.evidence_checked)}{isCheckDue(record) && <span className="text-warn"> (check due)</span>}</Fact>
        <Fact term="Human review"><ReviewState record={record} /></Fact>
        <Fact term="Category">{humanize(service.category)}</Fact>
      </dl>
      <p className="mt-7 flex flex-wrap gap-3 print:hidden">
        <a className="button" href={compareHref([service.id])}>Compare with another service</a>
        <button type="button" className="button" onClick={() => window.print()}>Print this record</button>
      </p>
      </PageHeader>

      <div className={`${CONTAINER} grid gap-x-20 pb-20 lg:grid-cols-[1fr_14rem]`}>
      <nav aria-label="On this page" className="pt-16 max-lg:hidden lg:order-2 print:hidden">
        <div className="sticky top-8">
          <p className="mb-2 font-semibold">On this page</p>
          <ul className="border-l border-line">
            {contents.map(({ id, title }) => (
              // The click also moves when the address already points here, which fires no navigation.
              <li key={id}><a className="flex min-h-10 items-center py-1.5 pl-4 text-muted hover:text-ink hover:underline" href={recordHref(service.id, id)} onClick={() => jumpTo(id)}>{title}</a></li>
            ))}
          </ul>
        </div>
      </nav>
      <div className="min-w-0">
      {isCheckDue(record) && <p className="mt-10 max-w-prose rounded bg-warn-soft px-4 py-3">The documentation behind this record was last checked more than {REVIEW_DAYS} days ago. Read the linked pages before you rely on it.</p>}
      {changedPages.length > 0 && <p className="mt-10 max-w-prose rounded bg-warn-soft px-4 py-3">{changedPages.length === 1 ? 'One cited page' : `${changedPages.length} cited pages`} changed, moved or disappeared after this record was checked. Nobody has reviewed that yet. The sources below show which.</p>}

      <Section title="What is documented" id="documented">
        {(hybrid.status === 'not_publicly_confirmed' || hybrid.status === 'documented_unsupported') && <p className="mb-7 max-w-prose rounded bg-sunken px-4 py-3">{STATUS_HELP[hybrid.status]}</p>}
        <div className="space-y-8">
          <Statement capability={hybrid} record={record} provider={provider} />
          <Facts capability={hybrid} />
          <AppliesTo capability={hybrid} />
        </div>
      </Section>

      <Section title="Connections" id="connections">
        <ConnectionPath capability={hybrid} />
        <div className="mt-10">
          <Sub title="Covered" flush>{covered.length ? <ConnectionRows rows={covered} href={connectionHref} /> : <p className="text-muted">No connection is documented as using hybrid key exchange.</p>}</Sub>
        </div>
        {uncovered.length > 0 && <div className="mt-10"><Sub title="Not covered or not confirmed" flush><ConnectionRows rows={uncovered} href={connectionHref} /></Sub></div>}
      </Section>

      <Section title="Configuration" id="configuration">
        <p className="max-w-prose">{configuration.summary}</p>
        {configuration.customer_action_required !== null && (
          <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
            <Fact term="Can you change it?">{configuration.configurable ? 'Yes' : 'No'}</Fact>
          </dl>
        )}
        {configuration.policies.length > 0 && <Policies policies={configuration.policies} />}
      </Section>

      <Section title="Prerequisites and limits" id="limits">
        <div className="space-y-8">
          {limits.length > 0 && <Sub title="Requirements" flush><BulletList items={limits} /></Sub>}
          <Sub title="Fallback" flush><p className="max-w-prose">{hybrid.fallback.description}</p></Sub>
          {hybrid.limitations.length > 0 && <Sub title="Known limitations" flush><BulletList items={hybrid.limitations} /></Sub>}
          {record.notes.length > 0 && <Sub title="Notes" flush><BulletList items={record.notes} /></Sub>}
        </div>
      </Section>

      {others.length > 0 && (
        <Section title="Related capabilities" id="related">
          <div className="space-y-5">
            {others.map((cap) => <RelatedCapability key={cap.id} capability={cap} record={record} provider={provider} />)}
          </div>
        </Section>
      )}

      <Section title="Official documentation" id="evidence">
        <ul className="divide-y divide-line border-y border-line">
          {record.evidence.map((item) => (
            <li key={item.id} id={`source-${item.id}`} tabIndex={-1} className="scroll-mt-6 py-4">
              <ExternalLink href={item.url}>{item.title}</ExternalLink>
              <span className="hidden text-sm break-all print:block">{item.url}</span>
              <p className="text-sm text-muted">
                {humanize(item.type)}{item.published_date && `, published ${formatDate(item.published_date)}`}. Page checked {formatDate(item.last_checked)}.
                {' '}Supports: {record.capabilities.filter((cap) => cap.evidence_refs.includes(item.id)).map(({ name }) => name).join(', ')}.
              </p>
              <PageChange found={pageChanges.get(item.url)} repo={repo} />
              <p className="mt-1.5 flex flex-wrap gap-x-5">
                <CopyLink href={recordHref(service.id, `source-${item.id}`)} name={item.title} />
                <CopyButton label="Copy citation" name={`for ${item.title}`} text={`${provider}, "${item.title}", ${item.url}${item.last_checked ? `, checked ${item.last_checked}` : ''}`} />
              </p>
            </li>
          ))}
        </ul>
        {service.resource_types.length > 0 && <p className="mt-4 max-w-prose text-sm text-muted">Resource types: {service.resource_types.join(', ')}</p>}
      </Section>

      <Section title="Review" id="review">
        <dl className="flex flex-wrap gap-x-12 gap-y-4">
          <Fact term="Human review"><ReviewState record={record} /></Fact>
          <Fact term="Oldest page check behind this claim">{formatDate(record.derived.evidence_checked)}</Fact>
          <Fact term="Record last compared with its pages">{formatDate(verification.last_verified)}</Fact>
        </dl>
        <p className="mt-5 max-w-prose text-muted">How it was checked: {verification.method}</p>
        {repo && (
          <div className="mt-6 print:hidden">
            <p className="max-w-prose">Read the pages under "Official documentation", then tell us whether this record matches them. You need a GitHub account, and your review is public. A maintainer checks it before the record changes.</p>
            <p className="mt-4"><ExternalLink className="button button-primary" href={reviewUrl(repo, record)}>Review this record</ExternalLink></p>
            <p className="mt-7 max-w-prose">Found a mistake or a newer page? Anyone can suggest a change with a link to {provider}'s own public documentation. Do not post confidential or preview information.</p>
            <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2"><ExternalLink href={reportUrl(repo, record)}>Report a problem</ExternalLink><ExternalLink href={editUrl(repo, record)}>Edit this record</ExternalLink></p>
          </div>
        )}
      </Section>

      <Section title="Changes" id="changes">
        {history ? <EventList events={history.events.filter((event) => event.service === service.id)} /> : history === null ? <Unavailable /> : <p role="status">Loading the changes…</p>}
      </Section>
      </div>
      </div>
    </>
  )
}

function jumpTo(id: string) {
  const target = document.getElementById(id)
  if (!target) return
  if (target instanceof HTMLDetailsElement) target.open = true
  target.scrollIntoView()
  const focusable = target instanceof HTMLDetailsElement ? target.querySelector('summary') : target
  focusable?.focus({ preventScroll: true })
}

const PAGE_CHANGES = { changed: 'The page changed after it was checked', missing: 'The page no longer exists', moved: 'The page has moved' }

function PageChange({ found, repo }: { found?: NonNullable<History['documentation_changes']>[number]; repo: string | null }) {
  if (!found) return null
  return <p className="mt-1 text-sm font-medium text-warn">{PAGE_CHANGES[found.kind]}, waiting for review.{repo && <> <ExternalLink href={issueUrl(repo, found.issue)}>See the finding</ExternalLink></>}</p>
}

/** What the provider says and what this project concludes from it, always apart. */
function Statement({ capability: cap, record, provider }: { capability: Capability; record: ServiceRecord; provider: string }) {
  const sources = (refs: string[]) => record.evidence.filter(({ id }) => refs.includes(id)).map((item, index) => <span key={item.id}>{index > 0 && '; '}<ExternalLink href={item.url}>{item.title}</ExternalLink></span>)
  return (
    <dl className="grid gap-x-12 gap-y-7 md:grid-cols-2">
      {cap.provider_statement && (
        <div>
          <dt className="font-semibold">What {provider} says</dt>
          <dd className="mt-1.5 max-w-prose">{cap.provider_statement.text}<span className="mt-2 block text-sm text-muted">Paraphrased from {sources(cap.provider_statement.evidence_refs)}</span></dd>
        </div>
      )}
      <div>
        <dt className="font-semibold">How this project classifies it</dt>
        <dd className="mt-1.5 max-w-prose">{cap.status_basis}{!cap.provider_statement && <span className="mt-2 block text-sm text-muted">Based on {sources(cap.evidence_refs)}</span>}</dd>
      </div>
    </dl>
  )
}

function Facts({ capability: cap }: { capability: Capability }) {
  const protocol = [cap.protocol, cap.protocol_version].filter(Boolean).join(' ')
  return (
    <dl className="flex flex-wrap gap-x-12 gap-y-4">
      <Fact term="Type">{TYPE_LABELS[cap.type] ?? humanize(cap.type)}</Fact>
      {protocol && <Fact term="Protocol">{protocol}{!cap.protocol_version && <span className="text-muted"> (version not stated)</span>}</Fact>}
      <Fact term="Evidence">{EVIDENCE_LABELS[cap.evidence_status]}</Fact>
      <Fact term="Algorithms">
        {cap.algorithms.length ? <span className="flex flex-wrap gap-1.5">{cap.algorithms.map(({ name }) => <Algorithm key={name} name={name} />)}</span> : <span className="text-muted">None stated in the reviewed pages</span>}
      </Fact>
    </dl>
  )
}

/** Versions and platforms, only for capabilities that depend on them. What the pages leave out is said, not guessed. */
function AppliesTo({ capability: cap }: { capability: Capability }) {
  if (!cap.applies_to) return null
  const versions = minimumVersions(cap)
  const notStated = <span className="text-muted">Not stated in the reviewed pages</span>
  return (
    <dl className="grid gap-x-12 gap-y-4 sm:grid-cols-[auto_1fr]">
      <Fact term="Minimum version">{versions.length ? versions.join(', ') : notStated}</Fact>
      <Fact term="Platforms">{cap.applies_to.platforms ? <ul>{cap.applies_to.platforms.map((name) => <li key={name}>{name}</li>)}</ul> : notStated}</Fact>
    </dl>
  )
}

function RelatedCapability({ capability: cap, record, provider }: { capability: Capability; record: ServiceRecord; provider: string }) {
  const flag = flagOf(cap)
  return (
    <details id={`capability-${cap.id}`} className="panel group scroll-mt-6" open={cap.requires_review}>
      <summary className="flex min-h-16 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 16 16" className="size-4 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
        <h3 className="text-lg font-semibold">{cap.name}</h3>
        <span className="flex flex-wrap gap-2"><Badge kind={cap.status} />{flag && <Badge kind={flag} />}</span>
      </summary>
      <div className="space-y-8 border-t border-line p-5">
        {relevanceOf(cap) && <p className="font-medium">{relevanceOf(cap)}</p>}
        <Statement capability={cap} record={record} provider={provider} />
        <Facts capability={cap} />
        <AppliesTo capability={cap} />
        <Sub title={`Where ${cap.name} applies`} flush><PlainScope capability={cap} /></Sub>
        {cap.requirements.length > 0 && <Sub title="Requirements" flush><BulletList items={cap.requirements} /></Sub>}
        <Sub title="Fallback" flush><p className="max-w-prose">{cap.fallback.description}</p></Sub>
        {cap.limitations.length > 0 && <Sub title="Known limitations" flush><BulletList items={cap.limitations} /></Sub>}
        <p><CopyLink href={recordHref(record.service.id, `capability-${cap.id}`)} name={cap.name} /></p>
      </div>
    </details>
  )
}

function Policies({ policies }: { policies: Policy[] }) {
  const groups = [...new Set(policies.flatMap((policy) => policy.hybrid_groups))].sort()
  return (
    <Sub title="Hybrid groups by policy">
      <div className="panel relative overflow-x-auto" tabIndex={0} role="region" aria-label="Hybrid groups by policy">
        <table className="w-full min-w-xl text-left">
          <thead className="border-b border-line bg-sunken text-sm">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Group</th>
              {policies.map((policy) => <th key={policy.id} scope="col" className="px-4 py-3 font-medium">{policy.name}{policy.is_default && ' (default)'}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {groups.map((group) => (
              <tr key={group}>
                <th scope="row" className="px-4 py-3 font-normal"><Algorithm name={group} /></th>
                {policies.map((policy) => (
                  <td key={policy.id} className="px-4 py-3">
                    {!policy.hybrid_groups.includes(group) ? <span className="text-muted">Not included</span> : policy.group_selection === 'fixed' ? <strong className="font-medium text-ok">Enabled</strong> : 'You choose'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="mt-4 space-y-2">
        {policies.map((policy) => (
          <div key={policy.id} className="max-w-prose"><dt className="inline font-medium">{policy.name}: </dt><dd className="inline text-muted">{policy.description}</dd></div>
        ))}
      </dl>
    </Sub>
  )
}

function Section({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="pt-14">
      <div className="mb-6"><SectionTitle id={id}>{title}</SectionTitle></div>
      {children}
    </section>
  )
}

function Sub({ title, flush, children }: { title: string; flush?: boolean; children: ReactNode }) {
  return <div className={flush ? '' : 'mt-6'}><h3 className="mb-3 text-lg font-semibold tracking-tight">{title}</h3>{children}</div>
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return <div><dt className="text-sm text-muted">{term}</dt><dd className="mt-0.5 font-medium">{children}</dd></div>
}
