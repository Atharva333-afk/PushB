import { compileMatcher, detectAi } from './detect/ai.js';
import { DEFAULT_AI_COAUTHORS, DEFAULT_AI_MESSAGE_PATTERNS } from './config/schema.js';
import type { PushCommit } from './events/types.js';

const rules = {
  enabled: true,
  coauthors: DEFAULT_AI_COAUTHORS.map((source) => compileMatcher(source)),
  messagePatterns: DEFAULT_AI_MESSAGE_PATTERNS.map((source) => compileMatcher(source)),
};

export function checkAi(commits: PushCommit[]): string | null {
  const match = detectAi(commits, rules);
  if (!match) return null;

  const id = match.commit.id.slice(0, 7);
  if (match.via === 'coauthor') return `commit ${id} was co-authored by ${match.evidence}`;
  return `commit ${id} matches ${match.pattern}`;
}