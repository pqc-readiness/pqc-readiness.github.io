import type { ReactNode } from 'react'
import { REVIEW_DAYS, STATUS_HELP, TYPE_LABELS, formatDate, humanize, hybridCapability, isCheckDue } from '../catalog'
import { Algorithm, Badge, BulletList, CONTAINER, ConnectionScope, ExternalLink, Fold, PageHeader, SectionTitle } from '../components'
import { editUrl, reportUrl, repositoryUrl } from '../repository'
import type { Capability, Policy, ServiceRecord } from '../types'

const RELEVANCE = {
  hybrid_pqc: null,
  quantum_resistant: 'Separate from hybrid key exchange. It does not protect the network connection.',
  prerequisite: 'Needed for hybrid key exchange, but not evidence of it.',
  none: 'Recorded for context. The documentation makes no post-quantum claim about it.',
}

export function ServiceDetail({ record, provider }: { record: ServiceRecord; provider: string }) {
  const hybrid = hybridCapability(record)
  const others = record.capabilities.filter((cap) => cap !== hybrid)
  const { configuration, verification } = record
  const repo = repositoryUrl()
  const contents = [
    { id: hybrid.id, title: 'What is covered' },
    { id: 'configuration', title: 'Configuration' },
    ...(others.length ? [{ id: 'related', title: 'Related capabilities' }] : []),
    ...(record.notes.length ? [{ id: 'notes', title: 'Notes' }] : []),
    { id: 'evidence', title: 'Official documentation' },
    ...(repo ? [{ id: 'improve', title: 'Improve this record' }] : []),
  ]

  return (
    <>
      <PageHeader
        title={record.service.name}
        lead={record.service.summary}
        before={<nav aria-label="Breadcrumb" className="mb-3"><a className="link inline-flex min-h-11 items-center" href="#/services">All services</a></nav>}
      >
      <dl className="mt-9 flex flex-wrap gap-x-12 gap-y-5 border-t border-line pt-6">
        <Fact term="Hybrid PQC">
          <span className="flex flex-wrap gap-x-5 gap-y-2"><Badge kind={hybrid.status} />{record.derived.requires_review && <Badge kind="requires_review" />}</span>
        </Fact>
        {configuration.customer_action_required !== null && <Fact term="Action needed from you">{configuration.customer_action_required ? 'Yes' : 'No'}</Fact>}
        <Fact term="Provider">{provider}</Fact>
        <Fact term="Last verified">{formatDate(verification.last_verified)}{isCheckDue(record) && <span className="text-warn"> (check due)</span>}</Fact>
        <Fact term="Reviewed by">{verification.reviewed_by ? <ExternalLink href={`https://github.com/${verification.reviewed_by}`}>{verification.reviewed_by}</ExternalLink> : 'No person yet'}</Fact>
        <Fact term="Category">{humanize(record.service.category)}</Fact>
      </dl>
      </PageHeader>

      <div className={`${CONTAINER} grid gap-x-20 pb-20 lg:grid-cols-[1fr_14rem]`}>
      <nav aria-label="On this page" className="pt-16 max-lg:hidden lg:order-2">
        <div className="sticky top-8">
          <p className="mb-2 font-semibold">On this page</p>
          <ul className="border-l border-line">
            {contents.map(({ id, title }) => (
              <li key={id}><button type="button" className="min-h-10 cursor-pointer py-1.5 pl-4 text-left text-muted hover:text-ink hover:underline" onClick={() => jumpTo(id)}>{title}</button></li>
            ))}
          </ul>
        </div>
      </nav>
      <div className="min-w-0">
      {isCheckDue(record) && <p className="mt-10 max-w-prose rounded bg-warn-soft px-4 py-3">Nobody has re-checked this record in the past {REVIEW_DAYS} days. Read the linked pages before you rely on it.</p>}

      <Section title="What is covered" id={hybrid.id}>
        {(hybrid.status === 'not_publicly_confirmed' || hybrid.status === 'documented_unsupported') && <p className="mb-7 max-w-prose rounded bg-sunken px-4 py-3">{STATUS_HELP[hybrid.status]}</p>}
        <CapabilityBody capability={hybrid} record={record} main />
      </Section>

      <Section title="Configuration" id="configuration">
        <p className="max-w-prose">{configuration.summary}</p>
        {configuration.customer_action_required !== null && (
          <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
            <Fact term="Can you change it?">{configuration.configurable ? 'Yes' : 'No'}</Fact>
          </dl>
        )}
        {configuration.policies.length > 0 && <Policies policies={configuration.policies} />}
        {configuration.prerequisites.length > 0 && <Sub title="Prerequisites"><BulletList items={configuration.prerequisites} /></Sub>}
      </Section>

      {others.length > 0 && (
        <Section title="Related capabilities" id="related">
          <div className="space-y-5">
            {others.map((cap) => (
              <details key={cap.id} className="panel group" open={cap.requires_review}>
                <summary className="flex min-h-16 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
                  <svg viewBox="0 0 16 16" className="size-4 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
                  <h3 className="text-lg font-semibold">{cap.name}</h3>
                  <span className="flex flex-wrap gap-2"><Badge kind={cap.status} />{cap.requires_review && <Badge kind="requires_review" />}</span>
                </summary>
                <div className="border-t border-line p-5">
                  {RELEVANCE[cap.pqc_relevance] && <p className="mb-5 font-medium">{RELEVANCE[cap.pqc_relevance]}</p>}
                  <CapabilityBody capability={cap} record={record} />
                </div>
              </details>
            ))}
          </div>
        </Section>
      )}

      {record.notes.length > 0 && <Section title="Notes" id="notes"><BulletList items={record.notes} /></Section>}

      <Section title="Official documentation" id="evidence">
        <ul className="divide-y divide-line border-y border-line">
          {record.evidence.map((item) => (
            <li key={item.id} className="py-3">
              <ExternalLink href={item.url}>{item.title}</ExternalLink>
              <p className="text-sm text-muted">
                {humanize(item.type)}{item.published_date && `, published ${formatDate(item.published_date)}`}. Page checked {formatDate(item.last_checked)}.
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-prose text-sm text-muted">Verification method: {verification.method}</p>
        {record.service.resource_types.length > 0 && <p className="mt-1 max-w-prose text-sm text-muted">Resource types: {record.service.resource_types.join(', ')}</p>}
      </Section>

      {repo && (
        <Section title="Improve this record" id="improve">
          <p className="max-w-prose">Found a mistake or a newer page? Anyone can suggest a change with a link to {provider}'s own public documentation. Do not post confidential or preview information.</p>
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2"><ExternalLink href={reportUrl(repo, record)}>Report a problem</ExternalLink><ExternalLink href={editUrl(repo, record)}>Edit this record</ExternalLink></p>
        </Section>
      )}
      </div>
      </div>
    </>
  )
}

/** Hash routes are taken by pages, so in-page links move focus themselves. */
function jumpTo(id: string) {
  const heading = document.getElementById(id)
  heading?.scrollIntoView()
  heading?.focus({ preventScroll: true })
}

/** The main capability opens with its scope and folds away how the status was decided. */
function CapabilityBody({ capability: cap, record, main }: { capability: Capability; record: ServiceRecord; main?: boolean }) {
  const evidence = record.evidence.filter((item) => cap.evidence_refs.includes(item.id))
  const protocol = [cap.protocol, cap.protocol_version].filter(Boolean).join(' ')
  const basis = (
    <>
      <p className="max-w-prose">{cap.status_basis}</p>
      <p className="mt-2 text-sm text-muted">
        Sources: {evidence.map((item, index) => <span key={item.id}>{index > 0 && '; '}<ExternalLink href={item.url}>{item.title}</ExternalLink></span>)}
      </p>
    </>
  )
  return (
    <div className="space-y-9">
      {main && <ConnectionScope capability={cap} />}
      <dl className="flex flex-wrap gap-x-12 gap-y-4">
        <Fact term="Type">{TYPE_LABELS[cap.type] ?? humanize(cap.type)}</Fact>
        {protocol && <Fact term="Protocol">{protocol}{!cap.protocol_version && <span className="text-muted"> (version not stated)</span>}</Fact>}
        <Fact term="Evidence">{humanize(cap.evidence_status)}</Fact>
        <Fact term="Algorithms">
          {cap.algorithms.length ? <span className="flex flex-wrap gap-1.5">{cap.algorithms.map(({ name }) => <Algorithm key={name} name={name} />)}</span> : <span className="text-muted">None stated in the reviewed pages</span>}
        </Fact>
      </dl>
      {!main && <Sub title="Connection scope" flush><ConnectionScope capability={cap} /></Sub>}
      {cap.requirements.length > 0 && <Sub title="Requirements" flush><BulletList items={cap.requirements} /></Sub>}
      <Sub title="Fallback" flush><p className="max-w-prose">{cap.fallback.description}</p></Sub>
      {cap.limitations.length > 0 && <Sub title="Known limitations" flush><BulletList items={cap.limitations} /></Sub>}
      {main ? <div className="border-t border-line"><Fold title="Why this status?" hint="Reasoning and sources">{basis}</Fold></div> : <Sub title="Why this status" flush>{basis}</Sub>}
    </div>
  )
}

function Policies({ policies }: { policies: Policy[] }) {
  const groups = [...new Set(policies.flatMap((policy) => policy.hybrid_groups))].sort()
  return (
    <Sub title="Hybrid groups by policy">
      <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Hybrid groups by policy">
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
