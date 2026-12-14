import type { FormData } from '@/context/FormDataContext';

/* ------------------------------------------------------------------ */
/*  Phase 0: Research Lab helpers                                      */
/* ------------------------------------------------------------------ */

export const DAILY_TARGETS = {
  log: 10,
  ideas: 10,
  keywords: 3,
  phrases: 5,
} as const;

/** Ideas the writer must record (each with a source) before the AI challenge unlocks. */
export const MIN_IDEAS_FOR_CHALLENGE = DAILY_TARGETS.ideas;

export const MINDSETS = ['Frustrated', 'Curious', 'Skeptical', 'Excited', 'Desperate', 'Bored', 'Hopeful'];

export const INTENTS = [
  { value: 'Browse', hint: 'Looking for something new (trends, styling)' },
  { value: 'Learn', hint: 'How do I choose or do this' },
  { value: 'Compare', hint: 'Which one is better' },
  { value: 'Buy', hint: 'Ready to purchase' },
];

export const KEYWORD_SOURCES = ['Instagram suggestions', 'YouTube suggestions', 'Google suggestions', 'Other search bar'];
export const KEYWORD_VARIANTS = ['Tamil script', 'Tanglish', 'English'];

export const PHRASE_SOURCES = [
  'Amazon',
  'Flipkart',
  'Meesho',
  'Myntra',
  'Snapdeal',
  'JioMart',
  'Comments',
  'Support or WhatsApp',
  'Other',
];

export const LOG_SOURCES = [
  'Marketplace review',
  'Marketplace Q&A',
  'Search suggestion',
  'Competitor comments',
  'Top video',
  'Support or WhatsApp',
  'Returns or complaints',
  'Own product knowledge',
];

export const EMOTIONS = ['Frustration', 'Curiosity', 'Doubt', 'Excitement', 'Fear of waste', 'Hope', 'Pride', 'Confusion'];

/** Where an idea came from. "AI suggested it" is intentionally not an option. */
export const IDEA_SOURCES = [
  'Research log',
  'Search suggestion',
  'Customer review',
  'Comment',
  'Top video',
  'Support or WhatsApp',
  'Own product knowledge',
];

export const SCORE_QUESTIONS = [
  { short: 'Specific', long: 'Has a number, name, time or cost' },
  { short: 'Viewer words', long: "Uses the viewer's own pain or wish" },
  { short: 'Searchable', long: 'Has a keyword people search' },
  { short: 'Visual', long: 'Can be shown without talking' },
  { short: 'Proof', long: 'Has a demo, number or experience' },
];

const GENERIC_PHRASES = [
  'things',
  'stuff',
  'tips',
  "in today's world",
  "let's talk about",
  'game-changer',
  'game changer',
  'revolutionary',
  'unlock your potential',
  'transform your life',
  'in conclusion',
  'furthermore',
  'moreover',
  "let's dive in",
];

export function genericHits(text: string): string[] {
  const lower = text.toLowerCase();
  return GENERIC_PHRASES.filter((p) => new RegExp(`(^|[^a-z])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(lower));
}

export function hasSpecific(text: string): boolean {
  return /\d/.test(text);
}

export function ideaScore(scores: boolean[]): number {
  return scores.filter(Boolean).length;
}

export function isFilledIdea(idea: { text: string; from: string }): boolean {
  return idea.text.trim().length >= 15 && idea.from.trim().length > 0;
}

export function isFilledLogRow(row: { source: string; saw: string; phrase: string }): boolean {
  return row.source.trim().length > 0 && row.saw.trim().length >= 5 && row.phrase.trim().length >= 3;
}

/** Soft check for the audience sentence. Returns a hint, never blocks. */
export function audienceHint(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  if (t.split(/\s+/).length < 8) return 'Add more detail: who they are, their problem and what they want.';
  if (!/\d/.test(t)) return 'Add an age or number so the person feels real.';
  return null;
}

/**
 * Indexes of the top 3 filled ideas that scored 4 or 5, best first.
 * Ideas that use generic phrases are excluded even if self-scored high, so ticking the boxes alone is not enough.
 */
export function shortlistIndexes(ideas: FormData['p0Ideas']): number[] {
  return ideas
    .map((idea, index) => ({ idea, index, score: ideaScore(idea.scores) }))
    .filter((x) => isFilledIdea(x.idea) && x.score >= 4 && genericHits(x.idea.text).length === 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 3)
    .map((x) => x.index);
}

export interface ResearchProgress {
  log: number;
  ideas: number;
  keywords: number;
  phrases: number;
  audience: boolean;
  complete: boolean;
  started: boolean;
}

export function researchProgress(data: FormData): ResearchProgress {
  const log = (data.p0Log ?? []).filter(isFilledLogRow).length;
  const ideas = (data.p0Ideas ?? []).filter(isFilledIdea).length;
  const keywords = (data.p0Keywords ?? []).filter((k) => k.term.trim() && k.source).length;
  const phrases = (data.p0Phrases ?? []).filter((p) => p.text.trim() && p.where).length;
  const audience = (data.p0Audience ?? '').trim().length > 0 && !!data.p0Mindset && !!data.p0Intent;
  const complete =
    audience &&
    log >= DAILY_TARGETS.log &&
    ideas >= DAILY_TARGETS.ideas &&
    keywords >= DAILY_TARGETS.keywords &&
    phrases >= DAILY_TARGETS.phrases;
  const started = audience || log + ideas + keywords + phrases > 0;
  return { log, ideas, keywords, phrases, audience, complete, started };
}

/**
 * Turns Phase 0 work into plain text for the Phase 1 research dump.
 * Written as short labeled lines so the nugget extractor can read it.
 */
export function buildResearchDump(data: FormData, pickedIndex: number | null, challengeSkipped: boolean): string {
  const lines: string[] = [];

  lines.push(`Audience: ${data.p0Audience.trim()}`);
  lines.push(`Viewer mindset before watching: ${data.p0Mindset}. Search intent: ${data.p0Intent}.`);
  lines.push('');

  const keywords = data.p0Keywords.filter((k) => k.term.trim());
  if (keywords.length) {
    lines.push('Searched keywords (from search bars):');
    keywords.forEach((k) => lines.push(`Keyword "${k.term.trim()}" seen in ${k.source || 'search bar'}${k.variant ? ` (${k.variant})` : ''}`));
    lines.push('');
  }

  const phrases = data.p0Phrases.filter((p) => p.text.trim());
  if (phrases.length) {
    lines.push('What customers said, in their own words:');
    phrases.forEach((p) => lines.push(`Customer said on ${p.where || 'unknown source'}: "${p.text.trim()}"`));
    lines.push('');
  }

  const log = data.p0Log.filter(isFilledLogRow);
  if (log.length) {
    lines.push('Research log:');
    log.forEach((r) =>
      lines.push(
        `Source ${r.source}. Saw: ${r.saw.trim()}. Phrase: "${r.phrase.trim()}".${r.emotion ? ` Emotion: ${r.emotion}.` : ''}${r.idea.trim() ? ` Idea: ${r.idea.trim()}.` : ''}`
      )
    );
    lines.push('');
  }

  const refs = data.p0References.filter((r) => r.url.trim() || r.why.trim());
  if (refs.length) {
    lines.push('Top videos studied:');
    refs.forEach((r) => lines.push(`Video ${r.url.trim() || '(no link)'}. Why it worked: ${r.why.trim() || '(not written)'}`));
    lines.push('');
  }

  if (pickedIndex !== null && data.p0Ideas[pickedIndex]) {
    const idea = data.p0Ideas[pickedIndex];
    lines.push(`Chosen idea for this video (writer's own, source: ${idea.from}, score ${ideaScore(idea.scores)} of 5):`);
    lines.push(idea.text.trim());
  }

  if (challengeSkipped) {
    lines.push('');
    lines.push('Note: AI challenge was skipped for this idea.');
  }

  return lines.join('\n').trim();
}
