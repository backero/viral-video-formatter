import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, ArrowRight, Check, Loader2, Lock, MessageCircleQuestion, Plus, RotateCcw } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Card } from '@/components/Card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { useFormData } from '@/context/FormDataContext';
import type { FormData, IdeaChallenge } from '@/context/FormDataContext';
import { listProjects, saveProject } from '@/lib/projectStore';
import { isLogged } from '@/lib/learnLoop';
import {
  DAILY_TARGETS,
  EMOTIONS,
  IDEA_SOURCES,
  INTENTS,
  KEYWORD_SOURCES,
  KEYWORD_VARIANTS,
  LOG_SOURCES,
  MIN_IDEAS_FOR_CHALLENGE,
  MINDSETS,
  PHRASE_SOURCES,
  SCORE_QUESTIONS,
  audienceHint,
  buildResearchDump,
  genericHits,
  hasSpecific,
  ideaScore,
  isFilledIdea,
  isFilledLogRow,
  researchProgress,
  shortlistIndexes,
} from '@/lib/researchLab';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const ACCENT = '#EC4899';

const fieldCls =
  'bg-bg-tertiary border-border-subtle text-text-primary placeholder:text-text-tertiary focus-visible:ring-[#EC4899]/30';
const triggerCls = 'bg-bg-tertiary border-border-subtle text-text-primary';

/* ------------------------------------------------------------------ */
/*  Small building blocks                                              */
/* ------------------------------------------------------------------ */

function StepTitle({ num, title, note }: { num: number; title: string; note?: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span
        className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-text-inverse"
        style={{ backgroundColor: ACCENT }}
      >
        {num}
      </span>
      <div>
        <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
        {note && <p className="mt-1 max-w-[68ch] text-sm text-text-secondary">{note}</p>}
      </div>
    </div>
  );
}

function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: React.ReactNode }) {
  return (
    <Label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-text-secondary">
      {children}
    </Label>
  );
}

function Example({ weak, strong }: { weak: string; strong: string }) {
  return (
    <p className="mt-1.5 text-xs leading-relaxed text-text-tertiary">
      <span className="text-text-secondary">Weak:</span> {weak}
      <br />
      <span className="text-text-secondary">Strong:</span> {strong}
    </p>
  );
}

function Meter({ label, value, target }: { label: string; value: number; target: number }) {
  const done = value >= target;
  return (
    <div className="min-w-[120px] flex-1">
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="text-text-secondary">{label}</span>
        <span className={cn('font-medium tabular-nums', done ? 'text-success' : 'text-text-primary')}>
          {Math.min(value, target)}/{target}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-bg-quaternary">
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{ width: `${Math.min(100, (value / target) * 100)}%`, backgroundColor: done ? '#22C55E' : ACCENT }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function Phase0() {
  const navigate = useNavigate();
  const { data, updateData, resetData } = useFormData();

  const [challenging, setChallenging] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const [skipChallenge, setSkipChallenge] = useState(false);

  const progress = useMemo(() => researchProgress(data), [data]);
  const shortlist = useMemo(() => shortlistIndexes(data.p0Ideas), [data.p0Ideas]);
  const filledIdeaCount = progress.ideas;
  const challengeUnlocked = filledIdeaCount >= MIN_IDEAS_FOR_CHALLENGE;
  const challenge = data.p0Challenge;
  const canContinue = data.p0Picked !== null && (challenge !== null || skipChallenge);

  /* --- row updaters (always copy arrays so saved defaults are never mutated) --- */
  const patchRow = <K extends 'p0Keywords' | 'p0Phrases' | 'p0References' | 'p0Log' | 'p0Ideas'>(
    key: K,
    index: number,
    patch: Partial<FormData[K][number]>
  ) => {
    const next = data[key].map((row, i) => (i === index ? { ...row, ...patch } : row)) as FormData[K];
    // Editing ideas makes any previous AI challenge stale.
    updateData({ [key]: next, ...(key === 'p0Ideas' ? { p0Challenge: null } : {}) } as Partial<FormData>);
  };

  const addLogRow = () =>
    updateData({ p0Log: [...data.p0Log, { source: '', saw: '', phrase: '', emotion: '', idea: '' }] });

  const toggleScore = (ideaIndex: number, scoreIndex: number) => {
    const scores = data.p0Ideas[ideaIndex].scores.map((v, i) => (i === scoreIndex ? !v : v));
    patchRow('p0Ideas', ideaIndex, { scores });
  };

  /* --- AI challenge --- */
  const handleChallenge = async () => {
    if (!challengeUnlocked) return;
    setChallenging(true);
    setChallengeError(null);
    try {
      const res = await fetch(`${API_BASE}/challenge-ideas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audience: data.p0Audience,
          mindset: data.p0Mindset,
          intent: data.p0Intent,
          keywords: data.p0Keywords.map((k) => k.term).filter((t) => t.trim()),
          phrases: data.p0Phrases.map((p) => p.text).filter((t) => t.trim()),
          ideas: data.p0Ideas
            .map((idea, index) => ({ index, text: idea.text, from: idea.from }))
            .filter((i) => isFilledIdea(i)),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Server responded ${res.status}`);
      }
      const json = await res.json();
      updateData({ p0Challenge: json.challenge as IdeaChallenge });
    } catch (err: any) {
      setChallengeError(
        err.message?.includes('fetch')
          ? 'Cannot reach the backend server. Is it running on localhost:3001?'
          : err.message || 'Challenge failed'
      );
    } finally {
      setChallenging(false);
    }
  };

  /* --- hand off to Phase 1 --- */
  const handleContinue = () => {
    if (!canContinue || data.p0Picked === null) return;
    const dump = buildResearchDump(data, data.p0Picked, challenge === null && skipChallenge);
    const firstRef = data.p0References.find((r) => r.url.trim());
    const snapshot = {
      ...data,
      research: dump,
      refUrl: firstRef ? firstRef.url.trim() : data.refUrl,
      // New research means earlier nuggets and later phases belong to a different video.
      nuggetOptions: null,
      selectedNuggetIndex: null,
      screenplay: null,
    };
    const id = saveProject(snapshot, 1, data.projectId);
    updateData({ ...snapshot, projectId: id });
    navigate('/phase/1');
  };

  const handleReset = () => {
    if (window.confirm('Clear all Research Lab entries and start fresh?')) {
      resetData();
      setSkipChallenge(false);
      setChallengeError(null);
    }
  };

  const audienceTip = audienceHint(data.p0Audience);

  // The most recent logged result, so the last test shapes today's research.
  const lastLesson = useMemo(() => {
    const logged = listProjects()
      .filter((p) => isLogged(p.data?.p7) && p.data.p7.nextTest.trim())
      .sort((a, b) => (b.data.p7.loggedAt ?? 0) - (a.data.p7.loggedAt ?? 0));
    return logged[0] ?? null;
  }, []);

  return (
    <Layout>
      <div className="mx-auto max-w-[920px] space-y-6 pb-24">
        {/* Intro */}
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Research Lab</h1>
          <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-text-secondary">
            Do this before Phase 1. Find your ideas in real customer words and real searches, write them yourself, and
            only then let AI challenge them. AI asks questions here. It never writes or replaces an idea.
          </p>
        </div>

        {lastLesson && (
          <div className="rounded-xl border border-border-subtle bg-bg-secondary px-5 py-4">
            <p className="text-sm font-medium text-text-primary">From your last logged video</p>
            <p className="mt-1 text-sm text-text-secondary">{lastLesson.title.slice(0, 90)}</p>
            <p className="mt-2 text-sm text-text-primary">
              <span className="text-text-secondary">Test next ({lastLesson.data.p7.variable.toLowerCase()}):</span>{' '}
              {lastLesson.data.p7.nextTest}
            </p>
            {lastLesson.data.p7.failed.trim() && (
              <p className="mt-1 text-sm text-text-secondary">
                <span className="text-text-secondary">What failed:</span> {lastLesson.data.p7.failed}
              </p>
            )}
          </div>
        )}

        {/* Daily quota */}
        <div
          className="sticky z-30 rounded-xl border border-border-subtle bg-bg-secondary/95 px-5 py-4 backdrop-blur"
          style={{ top: 64 }}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-text-primary">Today's research</p>
            {progress.complete ? (
              <span className="flex items-center gap-1.5 text-xs font-medium text-success">
                <Check size={14} /> Daily targets met
              </span>
            ) : (
              <span className="text-xs text-text-tertiary">Autosaves as you type</span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <Meter label="Log rows" value={progress.log} target={DAILY_TARGETS.log} />
            <Meter label="Customer phrases" value={progress.phrases} target={DAILY_TARGETS.phrases} />
            <Meter label="Search keywords" value={progress.keywords} target={DAILY_TARGETS.keywords} />
            <Meter label="Your ideas" value={progress.ideas} target={DAILY_TARGETS.ideas} />
          </div>
        </div>

        {/* 1. Audience */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={1}
            title="Who is watching"
            note="One real person, not 'everyone'. Pick the mood they are in right before the video and what they would type to search."
          />
          <div className="space-y-4">
            <div>
              <FieldLabel htmlFor="p0-audience">Describe the viewer in one sentence</FieldLabel>
              <Textarea
                id="p0-audience"
                rows={2}
                value={data.p0Audience}
                onChange={(e) => updateData({ p0Audience: e.target.value })}
                placeholder="A 28-year-old working woman who buys cotton sarees online but they fade, and wants one that lasts"
                className={fieldCls}
              />
              {audienceTip ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-warning">
                  <AlertTriangle size={12} /> {audienceTip}
                </p>
              ) : (
                <Example weak="Women who like fashion" strong="A 28-year-old working woman whose saree color faded and wants it to last" />
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel>What are they feeling just before they watch</FieldLabel>
                <Select value={data.p0Mindset} onValueChange={(v) => updateData({ p0Mindset: v })}>
                  <SelectTrigger className={triggerCls}>
                    <SelectValue placeholder="Choose a mood" />
                  </SelectTrigger>
                  <SelectContent>
                    {MINDSETS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <FieldLabel>What are they searching for</FieldLabel>
                <Select value={data.p0Intent} onValueChange={(v) => updateData({ p0Intent: v })}>
                  <SelectTrigger className={triggerCls}>
                    <SelectValue placeholder="Choose the search intent" />
                  </SelectTrigger>
                  <SelectContent>
                    {INTENTS.map((i) => (
                      <SelectItem key={i.value} value={i.value}>
                        {i.value}: {i.hint}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </Card>

        {/* 2. Search keywords */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={2}
            title="What they type in the search bar"
            note="Type a seed word into Instagram, YouTube or Google, then add letters a to z and copy the suggestions. Check Tamil script, Tanglish and English spellings."
          />
          <div className="space-y-3">
            {data.p0Keywords.map((k, i) => (
              <div key={i} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px_160px]">
                <Input
                  aria-label={`Search keyword ${i + 1}`}
                  value={k.term}
                  onChange={(e) => patchRow('p0Keywords', i, { term: e.target.value })}
                  placeholder={i === 0 ? 'saree color fade' : 'Keyword exactly as suggested'}
                  className={fieldCls}
                />
                <Select value={k.source} onValueChange={(v) => patchRow('p0Keywords', i, { source: v })}>
                  <SelectTrigger aria-label={`Keyword ${i + 1} source`} className={triggerCls}>
                    <SelectValue placeholder="Where you saw it" />
                  </SelectTrigger>
                  <SelectContent>
                    {KEYWORD_SOURCES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={k.variant} onValueChange={(v) => patchRow('p0Keywords', i, { variant: v })}>
                  <SelectTrigger aria-label={`Keyword ${i + 1} spelling`} className={triggerCls}>
                    <SelectValue placeholder="Spelling" />
                  </SelectTrigger>
                  <SelectContent>
                    {KEYWORD_VARIANTS.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </Card>

        {/* 3. Customer phrases */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={3}
            title="What customers say in their own words"
            note="Read 1-star, 3-star and 5-star reviews and questions on our products and competitors. Copy the exact phrase. Do not paraphrase."
          />
          <div className="space-y-3">
            {data.p0Phrases.map((p, i) => (
              <div key={i} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
                <Input
                  aria-label={`Customer phrase ${i + 1}`}
                  value={p.text}
                  onChange={(e) => patchRow('p0Phrases', i, { text: e.target.value })}
                  placeholder={i === 0 ? 'first wash-la color poiduchu' : 'Exact customer words'}
                  className={fieldCls}
                />
                <Select value={p.where} onValueChange={(v) => patchRow('p0Phrases', i, { where: v })}>
                  <SelectTrigger aria-label={`Phrase ${i + 1} source`} className={triggerCls}>
                    <SelectValue placeholder="Where it came from" />
                  </SelectTrigger>
                  <SelectContent>
                    {PHRASE_SOURCES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </Card>

        {/* 4. Top videos */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={4}
            title="What top videos do"
            note="Pick videos that got about five times the account's usual views. Study the mechanism: first frame, hook text, when the value appears, the emotion. Do not copy."
          />
          <div className="space-y-4">
            {data.p0References.map((r, i) => (
              <div key={i} className="grid grid-cols-1 gap-3 sm:grid-cols-[260px_1fr]">
                <Input
                  aria-label={`Top video link ${i + 1}`}
                  type="url"
                  value={r.url}
                  onChange={(e) => patchRow('p0References', i, { url: e.target.value })}
                  placeholder="https://..."
                  className={fieldCls}
                />
                <Input
                  aria-label={`Why top video ${i + 1} worked`}
                  value={r.why}
                  onChange={(e) => patchRow('p0References', i, { why: e.target.value })}
                  placeholder="It worked because... The hook worked because..."
                  className={fieldCls}
                />
              </div>
            ))}
          </div>
        </Card>

        {/* 5. Research log */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={5}
            title="Research log"
            note={`At least ${DAILY_TARGETS.log} rows every day. A row counts when it has a source, what you saw and an exact phrase.`}
          />
          <div className="space-y-4">
            {data.p0Log.map((row, i) => {
              const filled = isFilledLogRow(row);
              return (
                <div
                  key={i}
                  className={cn(
                    'rounded-lg border p-3',
                    filled ? 'border-[#EC4899]/30 bg-bg-tertiary/60' : 'border-border-subtle bg-bg-tertiary/30'
                  )}
                >
                  <div className="mb-2 flex items-center justify-between text-xs text-text-tertiary">
                    <span>Row {i + 1}</span>
                    {filled && (
                      <span className="flex items-center gap-1 text-success">
                        <Check size={12} /> Counted
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <Select value={row.source} onValueChange={(v) => patchRow('p0Log', i, { source: v })}>
                      <SelectTrigger aria-label={`Log row ${i + 1} source`} className={triggerCls}>
                        <SelectValue placeholder="Source" />
                      </SelectTrigger>
                      <SelectContent>
                        {LOG_SOURCES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={row.emotion} onValueChange={(v) => patchRow('p0Log', i, { emotion: v })}>
                      <SelectTrigger aria-label={`Log row ${i + 1} emotion`} className={triggerCls}>
                        <SelectValue placeholder="Emotion you noticed" />
                      </SelectTrigger>
                      <SelectContent>
                        {EMOTIONS.map((e) => (
                          <SelectItem key={e} value={e}>
                            {e}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      aria-label={`Log row ${i + 1}: what I saw`}
                      value={row.saw}
                      onChange={(e) => patchRow('p0Log', i, { saw: e.target.value })}
                      placeholder={i === 0 ? 'Color fades after the first wash (Flipkart, 1-star)' : 'What I saw'}
                      className={fieldCls}
                    />
                    <Input
                      aria-label={`Log row ${i + 1}: exact phrase`}
                      value={row.phrase}
                      onChange={(e) => patchRow('p0Log', i, { phrase: e.target.value })}
                      placeholder="Exact phrase"
                      className={fieldCls}
                    />
                    <Input
                      aria-label={`Log row ${i + 1}: idea`}
                      value={row.idea}
                      onChange={(e) => patchRow('p0Log', i, { idea: e.target.value })}
                      placeholder="Idea this suggests (optional)"
                      className={cn(fieldCls, 'md:col-span-2')}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <Button type="button" variant="ghost" onClick={addLogRow} className="mt-4 text-text-secondary hover:text-text-primary">
            <Plus size={16} className="mr-1.5" /> Add a row
          </Button>
        </Card>

        {/* 6. Own ideas */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={6}
            title="Your ideas"
            note={`Write ${DAILY_TARGETS.ideas} ideas in your own words and say where each one came from. Tick every question that is true. Ideas that score 4 or 5 are shortlisted.`}
          />
          <div className="space-y-4">
            {data.p0Ideas.map((idea, i) => {
              const score = ideaScore(idea.scores);
              const filled = isFilledIdea(idea);
              const shortlisted = shortlist.includes(i);
              const generic = genericHits(idea.text);
              const showSpecificHint = idea.text.trim().length >= 15 && !hasSpecific(idea.text);
              return (
                <div
                  key={i}
                  className={cn(
                    'rounded-lg border p-3',
                    shortlisted ? 'border-[#EC4899]/50 bg-bg-tertiary/70' : 'border-border-subtle bg-bg-tertiary/30'
                  )}
                >
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="text-text-tertiary">Idea {i + 1}</span>
                    <span className="flex items-center gap-3">
                      {shortlisted && <span className="font-medium" style={{ color: ACCENT }}>Shortlisted</span>}
                      <span className={cn('tabular-nums', score >= 4 ? 'text-success' : 'text-text-tertiary')}>
                        Score {score}/5
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
                    <Textarea
                      aria-label={`Idea ${i + 1}`}
                      rows={2}
                      value={idea.text}
                      onChange={(e) => patchRow('p0Ideas', i, { text: e.target.value })}
                      placeholder={i === 0 ? 'Show how to wash a cotton saree so the color stays after the first wash' : 'Your own idea'}
                      className={fieldCls}
                    />
                    <Select value={idea.from} onValueChange={(v) => patchRow('p0Ideas', i, { from: v })}>
                      <SelectTrigger aria-label={`Idea ${i + 1} source`} className={triggerCls}>
                        <SelectValue placeholder="Where it came from" />
                      </SelectTrigger>
                      <SelectContent>
                        {IDEA_SOURCES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Idea ${i + 1} score questions`}>
                    {SCORE_QUESTIONS.map((q, qi) => (
                      <button
                        key={q.short}
                        type="button"
                        title={q.long}
                        aria-pressed={idea.scores[qi]}
                        onClick={() => toggleScore(i, qi)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]/40',
                          idea.scores[qi]
                            ? 'border-[#EC4899] bg-[#EC4899]/15 text-text-primary'
                            : 'border-border-subtle text-text-secondary hover:border-border-medium'
                        )}
                      >
                        {q.short}
                      </button>
                    ))}
                  </div>
                  {(generic.length > 0 || showSpecificHint) && (
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-warning">
                      <AlertTriangle size={12} className="mt-0.5 flex-shrink-0" />
                      <span>
                        {generic.length > 0
                          ? `Too generic: "${generic.join('", "')}". Name the exact product, number or situation.`
                          : 'No number, cost or time in this idea. Add one to make it specific.'}
                      </span>
                    </p>
                  )}
                  {!filled && idea.text.trim().length > 0 && (
                    <p className="mt-2 text-xs text-text-tertiary">
                      Needs at least 15 characters and a source to count.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* 7. AI challenge */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={7}
            title="AI challenge"
            note="AI plays a skeptical viewer. It asks questions and points out vague parts. It does not write or rewrite your ideas."
          />
          {!challengeUnlocked ? (
            <div className="flex items-start gap-3 rounded-lg border border-border-subtle bg-bg-tertiary/40 p-4 text-sm text-text-secondary">
              <Lock size={16} className="mt-0.5 flex-shrink-0 text-text-tertiary" />
              <p>
                Unlocks after {MIN_IDEAS_FOR_CHALLENGE} ideas with sources. You have {filledIdeaCount} so far.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <Button
                type="button"
                onClick={handleChallenge}
                disabled={challenging}
                className="text-white hover:opacity-90"
                style={{ backgroundColor: ACCENT }}
              >
                {challenging ? (
                  <>
                    <Loader2 size={16} className="mr-2 animate-spin" /> Challenging your ideas
                  </>
                ) : (
                  <>
                    <MessageCircleQuestion size={16} className="mr-2" />
                    {challenge ? 'Challenge again' : 'Challenge my ideas'}
                  </>
                )}
              </Button>

              {challengeError && (
                <p className="flex items-start gap-2 text-sm text-error" role="alert">
                  <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" /> {challengeError}
                </p>
              )}

              {challenge && (
                <div className="space-y-4">
                  {challenge.ideas.map((c) => {
                    const idea = data.p0Ideas[c.index];
                    if (!idea) return null;
                    return (
                      <div key={c.index} className="rounded-lg border border-border-subtle bg-bg-tertiary/40 p-4">
                        <p className="text-sm font-medium text-text-primary">
                          Idea {c.index + 1}
                          {challenge.weakestIndex === c.index && (
                            <span className="ml-2 text-xs font-normal text-warning">Weakest</span>
                          )}
                        </p>
                        <p className="mt-1 text-sm text-text-secondary">{idea.text}</p>
                        {c.questions.length > 0 && (
                          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-text-primary">
                            {c.questions.map((q, qi) => (
                              <li key={qi}>{q}</li>
                            ))}
                          </ul>
                        )}
                        {c.vague.length > 0 && (
                          <p className="mt-3 text-xs text-text-secondary">
                            Vague parts: <span className="text-warning">{c.vague.join(', ')}</span>
                          </p>
                        )}
                        {c.evidence && <p className="mt-1 text-xs text-text-secondary">Missing proof: {c.evidence}</p>}
                      </div>
                    );
                  })}

                  {challenge.weakestIndex !== null && challenge.weakestReason && (
                    <p className="text-sm text-text-secondary">
                      <span className="font-medium text-text-primary">Weakest: idea {challenge.weakestIndex + 1}.</span>{' '}
                      {challenge.weakestReason}
                    </p>
                  )}

                  {challenge.researchGaps.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-sm font-medium text-text-primary">Research still missing</p>
                      <ul className="list-disc space-y-1 pl-5 text-sm text-text-secondary">
                        {challenge.researchGaps.map((g, gi) => (
                          <li key={gi}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {!challenge && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-text-tertiary">
                  <input
                    type="checkbox"
                    checked={skipChallenge}
                    onChange={(e) => setSkipChallenge(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#EC4899]"
                  />
                  AI is unavailable right now. Continue without the challenge.
                </label>
              )}
            </div>
          )}
        </Card>

        {/* 8. Pick one and continue */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <StepTitle
            num={8}
            title="Pick one idea and continue"
            note="One video, one point. The other ideas stay in your list for later videos. Your research is sent to Phase 1 as the research dump."
          />
          {shortlist.length === 0 ? (
            <p className="text-sm text-text-secondary">
              No shortlisted ideas yet. Score at least one idea 4 or 5 to choose it.
            </p>
          ) : (
            <div className="space-y-2" role="radiogroup" aria-label="Choose one idea for this video">
              {shortlist.map((i) => {
                const idea = data.p0Ideas[i];
                const picked = data.p0Picked === i;
                return (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={picked}
                    onClick={() => updateData({ p0Picked: i })}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EC4899]/40',
                      picked ? 'border-[#EC4899] bg-[#EC4899]/10' : 'border-border-subtle hover:border-border-medium'
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border',
                        picked ? 'border-[#EC4899]' : 'border-border-medium'
                      )}
                    >
                      {picked && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ACCENT }} />}
                    </span>
                    <span className="text-sm text-text-primary">
                      {idea.text}
                      <span className="ml-2 text-xs text-text-tertiary">
                        Idea {i + 1}, score {ideaScore(idea.scores)}/5, from {idea.from}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="ghost" onClick={handleReset} className="text-text-tertiary hover:text-text-primary">
              <RotateCcw size={14} className="mr-1.5" /> Start fresh
            </Button>
            <div className="flex flex-col items-end gap-1.5">
              <Button
                type="button"
                onClick={handleContinue}
                disabled={!canContinue}
                className="text-white hover:opacity-90 disabled:opacity-40"
                style={{ backgroundColor: ACCENT }}
              >
                Send research to Phase 1 <ArrowRight size={16} className="ml-2" />
              </Button>
              {!canContinue && (
                <span className="text-xs text-text-tertiary">
                  {data.p0Picked === null ? 'Pick one idea first.' : 'Run the AI challenge first.'}
                </span>
              )}
            </div>
          </div>
        </Card>
      </div>
    </Layout>
  );
}
