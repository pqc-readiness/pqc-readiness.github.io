import { EVIDENCE_LABELS, REVIEW_DAYS, STATUS_HELP, STATUS_LABELS } from '../catalog'
import { Badge, BulletList, CONTAINER, PageHeader, SCOPE, Strand } from '../components'
import { Topic } from './About'
import type { Status } from '../types'

export function Methodology() {
  return (
    <>
      <PageHeader title="Methodology" lead="How a page on a provider's site becomes a status here, and what that status does and does not tell you." />
      <div className={`${CONTAINER} divide-y divide-line pb-12`}>
        <Topic title="Sources">
          <p>Every confirmed claim cites a public page on the provider's own site. Blog posts by others, forum answers and news headlines are never evidence.</p>
          <p>Each record keeps two things apart: what the provider's pages say, in our words with links, and how this project classifies it, with the reason.</p>
        </Topic>
        <Topic title="Status">
          <p>A status describes one capability of one service. It comes from what the pages say, not from tests or announcements alone.</p>
          <dl className="space-y-4">
            {(Object.keys(STATUS_LABELS) as Status[]).map((kind) => <div key={kind}><dt><Badge kind={kind} /></dt><dd className="mt-1 pl-8 text-base text-muted">{STATUS_HELP[kind]}</dd></div>)}
          </dl>
          <p>TLS 1.3 or AES-256 on a page is never counted as post-quantum key exchange.</p>
        </Topic>
        <Topic title="Connections">
          <p>One service can take part in several connections, and each negotiates its own keys. Every record states them one by one.</p>
          <dl className="space-y-3">
            {SCOPE.map(({ key, label, help }) => <div key={key} className="flex items-center gap-x-4"><dt className="flex items-center gap-x-4 font-semibold"><Strand state={key} className="w-12 shrink-0" />{label}</dt><dd className="text-base text-muted">{help}</dd></div>)}
          </dl>
        </Topic>
        <Topic title="Evidence">
          <p>Separately from the status, each claim says how well the pages support it: {Object.values(EVIDENCE_LABELS).map((label) => label.toLowerCase()).join(', ')}. When two official pages disagree, the record says so instead of choosing quietly.</p>
        </Topic>
        <Topic title="Dates and review">
          <BulletList
            items={[
              `"Documentation checked" is the oldest date among the pages behind the hybrid claim. After more than ${REVIEW_DAYS} days it is marked as due.`,
              '"Human review" names a person who compared the record with its pages, and when. Until then the record says "Pending human review".',
              'Records were prepared with AI assistance. That is never shown as a human review.',
            ]}
          />
        </Topic>
        <Topic title="Changes">
          <p>A weekly job compares every cited page with the version that was last accepted. A relevant change opens an issue for a person to read. Nothing changes a status automatically: not a page change, not a headline.</p>
          <p><a className="link" href="#/changes">What's changed</a> is read from the project's version history.</p>
        </Topic>
        <Topic title="Counts and comparisons">
          <p>Providers have different numbers of services here, chosen by hand. Counts and comparisons show what is documented. They do not rank providers, and there is no score.</p>
        </Topic>
      </div>
    </>
  )
}
