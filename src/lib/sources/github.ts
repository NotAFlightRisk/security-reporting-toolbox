import { getJson, type Outcome } from '#lib/net/fetch.ts';
import {
  httpUrl,
  list,
  parsed,
  text,
  vectorVersion,
  weakness,
  type Score,
  type Weakness
} from './types.ts';

export interface AffectedPackage {
  /** GitHub's ecosystem key: npm, pip, maven, rust and so on */
  ecosystem: string;
  name: string;
  range: string;
  patched: string | null;
}

export interface Advisory {
  ghsa: string;
  cve: string | null;
  url: string;
  summary: string;
  description: string;
  severity: string;
  reviewed: boolean;
  published: string;
  updated: string;
  withdrawn: string | null;
  scores: Score[];
  weaknesses: Weakness[];
  packages: AffectedPackage[];
  references: string[];
}

type Json = Record<string, any>;

function scores(severities: Json | undefined): Score[] {
  return [severities?.cvss_v4, severities?.cvss_v3].flatMap((entry) => {
    const vector = text(entry?.vector_string);
    const version = vector ? vectorVersion(vector) : null;
    if (!version) return [];
    return [{ version, vector, score: typeof entry.score === 'number' ? entry.score : null }];
  });
}

/** GitHub writes descriptions in Markdown, and we show them as plain text */
export const plainText = (markdown: string) =>
  markdown
    .replace(/^ {0,3}(#{1,6}\s+|```.*$)/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export function parseAdvisory(json: unknown): Advisory | null {
  const advisory = json as Json;
  if (!text(advisory?.ghsa_id)) return null;
  return {
    ghsa: text(advisory.ghsa_id),
    cve: text(advisory.cve_id) || null,
    url: httpUrl(advisory.html_url) ?? `https://github.com/advisories/${text(advisory.ghsa_id)}`,
    summary: text(advisory.summary),
    description: plainText(text(advisory.description)),
    severity: text(advisory.severity),
    reviewed: advisory.type === 'reviewed',
    published: text(advisory.published_at),
    updated: text(advisory.updated_at),
    withdrawn: text(advisory.withdrawn_at) || null,
    scores: scores(advisory.cvss_severities),
    weaknesses: list<Json>(advisory.cwes).map((cwe) =>
      weakness(text(cwe?.cwe_id), text(cwe?.name))
    ),
    packages: list<Json>(advisory.vulnerabilities)
      .filter((entry) => text(entry?.package?.name))
      .map((entry) => ({
        ecosystem: text(entry.package.ecosystem),
        name: text(entry.package.name),
        range: text(entry.vulnerable_version_range),
        patched: text(entry.first_patched_version) || null
      })),
    references: list<string>(advisory.references).filter((url) => httpUrl(url))
  };
}

const base = 'https://api.github.com/advisories';

// GitHub's limit is 60 an hour without a key, so "give it a minute" would be a fib
function hourly<T>(outcome: Outcome<T>): Outcome<T> {
  if (outcome.status !== 'failed' || outcome.reason !== 'rate-limit') return outcome;
  const message = 'is rate limiting us (60 requests an hour without a key), try again later';
  return { ...outcome, message };
}

export const lookupAdvisory = async (ghsa: string) =>
  hourly(parsed(await getJson(`${base}/${ghsa}`), parseAdvisory));

/** a CVE can have several GHSAs (one per ecosystem, say), and none is a missing, not a failure */
export async function advisoriesForCve(cve: string): Promise<Outcome<Advisory[]>> {
  const outcome = parsed(await getJson(`${base}?cve_id=${cve}`), (data) => {
    const advisories = Array.isArray(data) ? data.map(parseAdvisory) : [null];
    return advisories.some((item) => item === null) ? null : (advisories as Advisory[]);
  });
  if (outcome.status === 'ok' && outcome.data.length === 0) return { status: 'missing' };
  return hourly(outcome);
}
