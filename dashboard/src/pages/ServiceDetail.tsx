import type { ReactNode } from 'react'
import { STATUS_HELP, TYPE_LABELS, formatDate, humanize, hybridCapability } from '../catalog'
import { Algorithm, Badge, BulletList, ConnectionScope, ExternalLink, PageTitle } from '../components'
import type { Capability, Policy, ServiceRecord } from '../types'

const RELEVANCE = {
  hybrid_pqc: null,
  quantum_resistant: 'Separate from hybrid key exchange. It does not protect the network connection.',
  prerequisite: 'Needed for hybrid key exchange, but not evidence of it.',
  none: 'Recorded for context. The documentation makes no post-quantum claim about it.',
}

export function ServiceDetail({ record }: { record: ServiceRecord }) {
  const hybrid = hybridCapability(record)
  const others = record.capabilities.filter((cap) => cap !== hybrid)
  const { configuration, verification } = record

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-4"><a className="link" href="#/services">All services</a></nav>
      <PageTitle>{record.service.name}</PageTitle>
      <p className="mt-4 max-w-prose text-lg text-muted">{record.service.summary}</p>
      <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
        <Fact term="Hybrid PQC">
          <span className="flex flex-wrap gap-2"><Badge kind={hybrid.status} />{record.derived.requires_review && <Badge kind="requires_review" />}</span>
        </Fact>
        <Fact term="Last verified">{formatDate(verification.last_verified)}</Fact>
        <Fact term="Category">{humanize(record.service.category)}</Fact>
      </dl>

      <Section title={hybrid.name} id={hybrid.id}>
        {hybrid.status === 'not_publicly_confirmed' && <p className="mb-5 max-w-prose border-l-4 border-control bg-sunken px-4 py-3">{STATUS_HELP.not_publicly_confirmed}</p>}
        <CapabilityBody capability={hybrid} record={record} />
      </Section>

      <Section title="Configuration" id="configuration">
        <p className="max-w-prose">{configuration.summary}</p>
        {configuration.customer_action_required !== null && (
          <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
            <Fact term="Customer action required">{configuration.customer_action_required ? 'Yes' : 'No'}</Fact>
            <Fact term="Customer configurable">{configuration.configurable ? 'Yes' : 'No'}</Fact>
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
                <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 [&::-webkit-details-marker]:hidden">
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

      <Section title="Official Microsoft documentation" id="evidence">
        <ul className="divide-y divide-line border-y border-line">
          {record.evidence.map((item) => (
            <li key={item.id} className="py-3">
              <ExternalLink href={item.url}>{item.title}</ExternalLink>
              <p className="text-sm text-muted">
                {humanize(item.type).replace('Microsoft learn', 'Microsoft Learn')}
                {item.published_date && ` · Published ${formatDate(item.published_date)}`}
                {` · Page checked ${formatDate(item.last_checked)}`}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-prose text-sm text-muted">Verification method: {verification.method}</p>
        <p className="mt-1 max-w-prose text-sm text-muted">Azure resource types: {record.service.resource_types.join(', ')}</p>
      </Section>
    </>
  )
}

function CapabilityBody({ capability: cap, record }: { capability: Capability; record: ServiceRecord }) {
  const evidence = record.evidence.filter((item) => cap.evidence_refs.includes(item.id))
  const protocol = [cap.protocol, cap.protocol_version].filter(Boolean).join(' ')
  return (
    <div className="space-y-6">
      <dl className="flex flex-wrap gap-x-10 gap-y-3">
        <Fact term="Type">{TYPE_LABELS[cap.type] ?? humanize(cap.type)}</Fact>
        {protocol && <Fact term="Protocol">{protocol}{!cap.protocol_version && <span className="text-muted"> (version not stated)</span>}</Fact>}
        <Fact term="Evidence">{humanize(cap.evidence_status)}</Fact>
        <Fact term="Algorithms">
          {cap.algorithms.length ? <span className="flex flex-wrap gap-1.5">{cap.algorithms.map(({ name }) => <Algorithm key={name} name={name} />)}</span> : <span className="text-muted">None stated in the reviewed pages</span>}
        </Fact>
      </dl>
      <Sub title="Connection scope" flush><ConnectionScope capability={cap} /></Sub>
      {cap.requirements.length > 0 && <Sub title="Requirements" flush><BulletList items={cap.requirements} /></Sub>}
      <Sub title="Fallback" flush><p className="max-w-prose">{cap.fallback.description}</p></Sub>
      {cap.limitations.length > 0 && <Sub title="Known limitations" flush><BulletList items={cap.limitations} /></Sub>}
      <Sub title="Why this status" flush>
        <p className="max-w-prose">{cap.status_basis}</p>
        <p className="mt-2 text-sm text-muted">
          Sources: {evidence.map((item, index) => <span key={item.id}>{index > 0 && '; '}<ExternalLink href={item.url}>{item.title}</ExternalLink></span>)}
        </p>
      </Sub>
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
    <section aria-labelledby={id} className="mt-12">
      <h2 id={id} className="mb-5 text-2xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  )
}

function Sub({ title, flush, children }: { title: string; flush?: boolean; children: ReactNode }) {
  return <div className={flush ? '' : 'mt-6'}><p className="mb-2 font-semibold">{title}</p>{children}</div>
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return <div><dt className="text-sm text-muted">{term}</dt><dd className="mt-0.5 font-medium">{children}</dd></div>
}
