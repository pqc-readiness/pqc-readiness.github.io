import type { ServiceRecord } from './types'

// The deploy workflow sets VITE_REPO_URL. Without it, links to the repository are hidden.
export function repositoryUrl(value: unknown = import.meta.env.VITE_REPO_URL): string | null {
  return typeof value === 'string' && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(value) ? value : null
}

// GitHub asks for a sign-in and fills in the form's fields by their ids.
function formUrl(repo: string, template: string, label: string, { service }: ServiceRecord): string {
  const query = new URLSearchParams({ template, title: `[${label}] ${service.name}`, record: `${service.provider}/${service.id}` })
  return `${repo}/issues/new?${query}`
}

export const reportUrl = (repo: string, record: ServiceRecord) => formUrl(repo, 'correction.yml', 'Correction', record)
export const reviewUrl = (repo: string, record: ServiceRecord) => formUrl(repo, 'review.yml', 'Review', record)

export function editUrl(repo: string, { service }: ServiceRecord): string {
  return `${repo}/edit/main/catalog/${service.provider}/${service.id}.yaml`
}

export const commitUrl = (repo: string, commit: string) => `${repo}/commit/${commit}`
export const issueUrl = (repo: string, issue: number) => `${repo}/issues/${issue}`

export const gapUrl = (repo: string) => `${repo}/issues/new?template=new-service.yml`
