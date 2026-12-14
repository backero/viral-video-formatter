import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, ArrowRight, Check, Loader2 } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { Card } from '@/components/Card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { emptyPhase7, useFormData } from '@/context/FormDataContext';
import type { Phase7Log } from '@/context/FormDataContext';
import { listProjects, listProjectsRemote, saveProject } from '@/lib/projectStore';
import type { ProjectSummary } from '@/lib/projectStore';
import {
  HOOK_ANSWERS,
  MIN_VIDEOS_FOR_MEDIAN,
  PLATFORMS,
  TEST_VARIABLES,
  compare,
  computeMetrics,
  formatNumber,
  hasNumbers,
  hasPostMortem,
  isLogged,
  oneVariableReminder,
  teamMedians,
  validateNumbers,
  warnNumbers,
  weakestStep,
} from '@/lib/learnLoop';
import type { Verdict } from '@/lib/learnLoop';

const ACCENT = '#84CC16';

const fieldCls =
  'bg-bg-tertiary border-border-subtle text-text-primary placeholder:text-text-tertiary focus-visible:ring-[#84CC16]/30';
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

function VerdictChip({ verdict }: { verdict: Verdict | null }) {
  if (!verdict) return null;
  const map: Record<Verdict, { text: string; cls: string }> = {
    above: { text: 'Above your usual', cls: 'text-success' },
    near: { text: 'Near your usual', cls: 'text-text-secondary' },
    below: { text: 'Below your usual', cls: 'text-warning' },
  };
  return <span className={cn('text-xs', map[verdict].cls)}>{map[verdict].text}</span>;
}

function Readout({ label, value, verdict }: { label: string; value: string; verdict: Verdict | null }) {
  return (
    <div className="rounded-lg border border-border-subtle bg-bg-tertiary/40 p-3">
      <p className="text-xs text-text-secondary">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-text-primary">{value}</p>
      <VerdictChip verdict={verdict} />
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={fieldCls}
      />
      {hint && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export default function Phase7() {
  const navigate = useNavigate();
  const { data, updateData, loadData, resetData } = useFormData();

  const [projects, setProjects] = useState<ProjectSummary[]>(() => listProjects());
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listProjectsRemote()
      .then((list) => {
        if (active) setProjects(list);
      })
      .finally(() => {
        if (active) setLoadingProjects(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const log = data.p7 ?? emptyPhase7();
  const set = (patch: Partial<Phase7Log>) => {
    setSavedMsg(null);
    updateData({ p7: { ...log, ...patch } });
  };

  const currentProject = projects.find((p) => p.id === data.projectId) || null;

  /* Logged results from OTHER videos power the team's own benchmarks. */
  const otherLogs = useMemo(
    () =>
      projects
        .filter((p) => p.id !== data.projectId && isLogged(p.data?.p7))
        .map((p) => ({ project: p, log: p.data.p7 })),
    [projects, data.projectId]
  );
  const medians = useMemo(() => teamMedians(otherLogs.map((x) => x.log)), [otherLogs]);
  const showCompare = medians.count >= MIN_VIDEOS_FOR_MEDIAN;

  const metrics = computeMetrics(log);
  const numbersOk = hasNumbers(log);
  const problems = validateNumbers(log);
  const warnings = warnNumbers(log);
  const postMortemOk = hasPostMortem(log);
  const weak = numbersOk ? weakestStep(metrics, medians) : null;
  const canSave = !!data.projectId && numbersOk && problems.length === 0 && postMortemOk;

  /* Pick which video you are logging. */
  const handlePick = (id: string) => {
    const p = projects.find((x) => x.id === id);
    if (!p) return;
    const saved: Phase7Log = { ...emptyPhase7(), ...(p.data.p7 || {}) };
    const lastBaseline = otherLogs.find((x) => x.log.baseline.trim())?.log.baseline || '';
    const lengthGuess = parseInt(String(p.data.estimatedLength ?? ''), 10);
    const prefilled: Phase7Log = {
      ...saved,
      platform: saved.platform || (PLATFORMS.includes(p.data.platform) ? p.data.platform : ''),
      lengthSec: saved.lengthSec || (Number.isFinite(lengthGuess) && lengthGuess > 0 ? String(lengthGuess) : ''),
      baseline: saved.baseline || lastBaseline,
    };
    loadData({ ...p.data, projectId: p.id, p7: prefilled });
    setSavedMsg(null);
  };

  const handleSave = () => {
    if (!canSave || !data.projectId) return;
    const logged: Phase7Log = { ...log, loggedAt: Date.now() };
    const snapshot = { ...data, p7: logged };
    // Keep the furthest build phase the video already reached; logging results does not change it.
    const phase = currentProject?.phase ?? 5;
    const id = saveProject(snapshot, phase, data.projectId);
    updateData({ p7: logged, projectId: id });
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, data: snapshot, updatedAt: Date.now() } : p)));
    setSavedMsg('Results saved. Your next test goes into the Research Lab banner.');
  };

  const handleNextVideo = () => {
    resetData();
    navigate('/phase/0');
  };

  /* Team review rows (all logged videos, including the one open now if saved). */
  const reviewRows = useMemo(() => {
    return projects
      .filter((p) => isLogged(p.data?.p7))
      .map((p) => ({ project: p, log: p.data.p7, m: computeMetrics(p.data.p7) }))
      .sort((a, b) => (b.log.loggedAt ?? 0) - (a.log.loggedAt ?? 0));
  }, [projects]);
  const allMedians = useMemo(() => teamMedians(reviewRows.map((r) => r.log)), [reviewRows]);
  const postMortemDone = reviewRows.filter((r) => hasPostMortem(r.log)).length;
  const withBaseline = reviewRows.filter((r) => r.m.vsBaseline !== null);
  const best = withBaseline.length > 1 ? withBaseline.reduce((a, b) => (b.m.vsBaseline! > a.m.vsBaseline! ? b : a)) : null;
  const weakest = withBaseline.length > 1 ? withBaseline.reduce((a, b) => (b.m.vsBaseline! < a.m.vsBaseline! ? b : a)) : null;

  return (
    <Layout>
      <div className="mx-auto max-w-[920px] space-y-6 pb-24">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary">Learn</h1>
          <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-text-secondary">
            Come back 48 hours after publishing. Enter the numbers, write what you learned, and choose one thing to test
            next. Your own results become your benchmarks, so you stop relying on numbers from blogs.
          </p>
        </div>

        {/* Video picker */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <FieldLabel>Which video are you logging</FieldLabel>
          {projects.length === 0 && !loadingProjects ? (
            <p className="text-sm text-text-secondary">No videos yet. Create a brief in the Research Lab first.</p>
          ) : (
            <Select value={data.projectId ?? ''} onValueChange={handlePick}>
              <SelectTrigger aria-label="Video to log" className={triggerCls}>
                <SelectValue placeholder={loadingProjects ? 'Loading videos' : 'Choose a video'} />
              </SelectTrigger>
              <SelectContent>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title.slice(0, 70)} ({p.creator}){isLogged(p.data?.p7) ? ' - logged' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Card>

        {data.projectId && (
          <>
            {/* 1. Published video */}
            <Card phaseAccent={ACCENT} hoverable={false}>
              <StepTitle num={1} title="The published video" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <FieldLabel htmlFor="p7-url">Link to the published video</FieldLabel>
                  <Input
                    id="p7-url"
                    type="url"
                    value={log.url}
                    onChange={(e) => set({ url: e.target.value })}
                    placeholder="https://..."
                    className={fieldCls}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="p7-date">Published on</FieldLabel>
                  <Input
                    id="p7-date"
                    type="date"
                    value={log.publishedAt}
                    onChange={(e) => set({ publishedAt: e.target.value })}
                    className={fieldCls}
                  />
                </div>
                <div>
                  <FieldLabel>Platform</FieldLabel>
                  <Select value={log.platform} onValueChange={(v) => set({ platform: v })}>
                    <SelectTrigger aria-label="Platform" className={triggerCls}>
                      <SelectValue placeholder="Choose a platform" />
                    </SelectTrigger>
                    <SelectContent>
                      {PLATFORMS.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </Card>

            {/* 2. Numbers */}
            <Card phaseAccent={ACCENT} hoverable={false}>
              <StepTitle
                num={2}
                title="The numbers"
                note="Copy them from the video's analytics screen. Names differ by platform, so use the closest match."
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <NumberField id="p7-views" label="Views" value={log.views} onChange={(v) => set({ views: v })} placeholder="12400" />
                <NumberField
                  id="p7-hold"
                  label="Watched past the first 3 seconds (%)"
                  value={log.hold}
                  onChange={(v) => set({ hold: v })}
                  placeholder="68"
                  hint="Or 100 minus the percent who swiped away"
                />
                <NumberField
                  id="p7-length"
                  label="Video length (seconds)"
                  value={log.lengthSec}
                  onChange={(v) => set({ lengthSec: v })}
                  placeholder="30"
                />
                <NumberField
                  id="p7-avg"
                  label="Average watch time (seconds)"
                  value={log.avgWatch}
                  onChange={(v) => set({ avgWatch: v })}
                  placeholder="11"
                />
                <NumberField id="p7-saves" label="Saves" value={log.saves} onChange={(v) => set({ saves: v })} placeholder="120" />
                <NumberField id="p7-shares" label="Shares" value={log.shares} onChange={(v) => set({ shares: v })} placeholder="45" />
                <NumberField
                  id="p7-search"
                  label="Views from search or explore (%)"
                  value={log.searchPct}
                  onChange={(v) => set({ searchPct: v })}
                  placeholder="optional"
                  hint="Only if the platform shows it"
                />
                <NumberField
                  id="p7-baseline"
                  label="Account's usual views per video"
                  value={log.baseline}
                  onChange={(v) => set({ baseline: v })}
                  placeholder="3000"
                  hint="Typical views on recent videos"
                />
              </div>

              {problems.length > 0 && (
                <ul className="mt-4 space-y-1 text-sm text-error" role="alert">
                  {problems.map((p) => (
                    <li key={p} className="flex items-start gap-1.5">
                      <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" /> {p}
                    </li>
                  ))}
                </ul>
              )}
              {warnings.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-warning">
                  {warnings.map((w) => (
                    <li key={w} className="flex items-start gap-1.5">
                      <AlertTriangle size={12} className="mt-0.5 flex-shrink-0" /> {w}
                    </li>
                  ))}
                </ul>
              )}

              {numbersOk && problems.length === 0 && (
                <div className="mt-6">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Readout
                      label="Stayed past 3 seconds"
                      value={metrics.hold !== null ? `${formatNumber(metrics.hold, 0)}%` : '-'}
                      verdict={showCompare ? compare(metrics.hold, medians.hold) : null}
                    />
                    <Readout
                      label="Average share of video watched"
                      value={metrics.watchPct !== null ? `${formatNumber(metrics.watchPct, 0)}%` : '-'}
                      verdict={showCompare ? compare(metrics.watchPct, medians.watchPct) : null}
                    />
                    <Readout
                      label="Saves per 1,000 views"
                      value={formatNumber(metrics.savesPer1k, 1)}
                      verdict={showCompare ? compare(metrics.savesPer1k, medians.savesPer1k) : null}
                    />
                    <Readout
                      label="Shares per 1,000 views"
                      value={formatNumber(metrics.sharesPer1k, 1)}
                      verdict={showCompare ? compare(metrics.sharesPer1k, medians.sharesPer1k) : null}
                    />
                  </div>
                  {metrics.vsBaseline !== null && (
                    <p className="mt-3 text-sm text-text-secondary">
                      This video got{' '}
                      <span className="font-medium text-text-primary">{formatNumber(metrics.vsBaseline, 1)} times</span> the
                      account's usual views.
                    </p>
                  )}
                  <p className="mt-2 text-xs text-text-tertiary">
                    {showCompare
                      ? `Compared with the median of ${medians.count} other videos you logged.`
                      : `Comparisons start after ${MIN_VIDEOS_FOR_MEDIAN} other videos are logged (${medians.count} so far). Until then these are just your numbers.`}
                  </p>
                  {weak && (
                    <p className="mt-3 rounded-lg border border-border-subtle bg-bg-tertiary/40 p-3 text-sm text-text-primary">
                      {weak}
                    </p>
                  )}
                </div>
              )}
            </Card>

            {/* 3. Post-mortem */}
            <Card phaseAccent={ACCENT} hoverable={false}>
              <StepTitle
                num={3}
                title="What happened"
                note="Open the retention graph before you answer. Write what you see, not what you hoped."
              />
              <div className="space-y-5">
                <div>
                  <FieldLabel>Did the hook work</FieldLabel>
                  <div className="flex gap-2" role="radiogroup" aria-label="Did the hook work">
                    {HOOK_ANSWERS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        role="radio"
                        aria-checked={log.hookWorked === a}
                        onClick={() => set({ hookWorked: a })}
                        className={cn(
                          'rounded-full border px-4 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84CC16]/40',
                          log.hookWorked === a
                            ? 'border-[#84CC16] bg-[#84CC16]/15 text-text-primary'
                            : 'border-border-subtle text-text-secondary hover:border-border-medium'
                        )}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <FieldLabel htmlFor="p7-dropoff">Where did most people leave, and why</FieldLabel>
                  <Textarea
                    id="p7-dropoff"
                    rows={2}
                    value={log.dropoff}
                    onChange={(e) => set({ dropoff: e.target.value })}
                    placeholder="Biggest drop at second 7, when the explanation started before the demo"
                    className={fieldCls}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="p7-who">Who actually came</FieldLabel>
                  <Textarea
                    id="p7-who"
                    rows={2}
                    value={log.whoCame}
                    onChange={(e) => set({ whoCame: e.target.value })}
                    placeholder="Mostly women 25 to 34, many from Chennai. Matches the viewer in the Research Lab"
                    className={fieldCls}
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <FieldLabel htmlFor="p7-worked">What worked</FieldLabel>
                    <Textarea
                      id="p7-worked"
                      rows={3}
                      value={log.worked}
                      onChange={(e) => set({ worked: e.target.value })}
                      placeholder="The before and after in the first frame"
                      className={fieldCls}
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="p7-failed">What failed</FieldLabel>
                    <Textarea
                      id="p7-failed"
                      rows={3}
                      value={log.failed}
                      onChange={(e) => set({ failed: e.target.value })}
                      placeholder="The call to action was too long and nobody saved it"
                      className={fieldCls}
                    />
                  </div>
                </div>
              </div>
            </Card>

            {/* 4. Next test */}
            <Card phaseAccent={ACCENT} hoverable={false}>
              <StepTitle
                num={4}
                title="One thing to test next"
                note="Change one variable per video. If you change two, you will not know which one made the difference."
              />
              <div className="space-y-4">
                <div>
                  <FieldLabel>What will you change</FieldLabel>
                  <Select value={log.variable} onValueChange={(v) => set({ variable: v })}>
                    <SelectTrigger aria-label="Variable to test" className={triggerCls}>
                      <SelectValue placeholder="Choose one variable" />
                    </SelectTrigger>
                    <SelectContent>
                      {TEST_VARIABLES.map((v) => (
                        <SelectItem key={v.value} value={v.value}>
                          {v.value}: {v.hint}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-1.5 text-xs text-text-tertiary">{oneVariableReminder(log.variable)}</p>
                </div>
                <div>
                  <FieldLabel htmlFor="p7-test">What will you try, and what do you expect to happen</FieldLabel>
                  <Textarea
                    id="p7-test"
                    rows={2}
                    value={log.nextTest}
                    onChange={(e) => set({ nextTest: e.target.value })}
                    placeholder="Open with the before and after instead of the question. Expect more people past 3 seconds"
                    className={fieldCls}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="p7-last">Result of the test you planned last time (optional)</FieldLabel>
                  <Input
                    id="p7-last"
                    value={log.lastTestResult}
                    onChange={(e) => set({ lastTestResult: e.target.value })}
                    placeholder="Worked, unclear, or did not work, and why"
                    className={fieldCls}
                  />
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-text-tertiary">
                  {!numbersOk && 'Enter views, 3-second hold, average watch time and video length. '}
                  {numbersOk && !postMortemOk && 'Answer every question in step 3 and step 4 (at least a short sentence). '}
                </div>
                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={!canSave}
                  className="text-text-inverse hover:opacity-90 disabled:opacity-40"
                  style={{ backgroundColor: ACCENT }}
                >
                  <Check size={16} className="mr-2" /> Save results
                </Button>
              </div>

              {savedMsg && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#84CC16]/30 bg-[#84CC16]/10 p-3">
                  <p className="text-sm text-text-primary">{savedMsg}</p>
                  <Button type="button" variant="ghost" onClick={handleNextVideo} className="text-text-primary">
                    Start the next video <ArrowRight size={16} className="ml-2" />
                  </Button>
                </div>
              )}
            </Card>
          </>
        )}

        {/* Team review */}
        <Card phaseAccent={ACCENT} hoverable={false}>
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-text-primary">Team review</h2>
            <p className="mt-1 max-w-[68ch] text-sm text-text-secondary">
              Use this in the weekly session. Look at the best and weakest videos, then read what the team learned.
            </p>
          </div>

          {loadingProjects && reviewRows.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <Loader2 size={14} className="animate-spin" /> Loading team results
            </p>
          ) : reviewRows.length === 0 ? (
            <p className="text-sm text-text-secondary">
              No results logged yet. The first video you log starts your own benchmarks.
            </p>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Readout label="Videos logged" value={String(reviewRows.length)} verdict={null} />
                <Readout
                  label="Post-mortems complete"
                  value={`${postMortemDone}/${reviewRows.length}`}
                  verdict={null}
                />
                <Readout label="Median 3-second hold" value={allMedians.hold !== null ? `${formatNumber(allMedians.hold, 0)}%` : '-'} verdict={null} />
                <Readout
                  label="Median share watched"
                  value={allMedians.watchPct !== null ? `${formatNumber(allMedians.watchPct, 0)}%` : '-'}
                  verdict={null}
                />
              </div>

              {best && weakest && best.project.id !== weakest.project.id && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border-subtle bg-bg-tertiary/40 p-3">
                    <p className="text-xs text-success">Best compared with usual views</p>
                    <p className="mt-1 text-sm text-text-primary">{best.project.title.slice(0, 90)}</p>
                    <p className="mt-0.5 text-xs text-text-tertiary">{formatNumber(best.m.vsBaseline, 1)} times usual</p>
                  </div>
                  <div className="rounded-lg border border-border-subtle bg-bg-tertiary/40 p-3">
                    <p className="text-xs text-warning">Weakest compared with usual views</p>
                    <p className="mt-1 text-sm text-text-primary">{weakest.project.title.slice(0, 90)}</p>
                    <p className="mt-0.5 text-xs text-text-tertiary">{formatNumber(weakest.m.vsBaseline, 1)} times usual</p>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border-subtle text-xs text-text-secondary">
                      <th className="py-2 pr-3 font-medium">Video</th>
                      <th className="px-3 py-2 text-right font-medium">Views</th>
                      <th className="px-3 py-2 text-right font-medium">Vs usual</th>
                      <th className="px-3 py-2 text-right font-medium">3-sec hold</th>
                      <th className="px-3 py-2 text-right font-medium">Watched</th>
                      <th className="px-3 py-2 text-right font-medium">Saves/1k</th>
                      <th className="py-2 pl-3 text-right font-medium">Shares/1k</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviewRows.map((r) => (
                      <tr key={r.project.id} className="border-b border-border-subtle/60 align-top">
                        <td className="py-2.5 pr-3">
                          <p className="text-text-primary">{r.project.title.slice(0, 60)}</p>
                          <p className="text-xs text-text-tertiary">{r.project.creator}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-text-primary">{formatNumber(r.m.views)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-text-primary">
                          {r.m.vsBaseline !== null ? `${formatNumber(r.m.vsBaseline, 1)}x` : '-'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-text-primary">
                          {r.m.hold !== null ? `${formatNumber(r.m.hold, 0)}%` : '-'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-text-primary">
                          {r.m.watchPct !== null ? `${formatNumber(r.m.watchPct, 0)}%` : '-'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-text-primary">{formatNumber(r.m.savesPer1k, 1)}</td>
                        <td className="py-2.5 pl-3 text-right tabular-nums text-text-primary">{formatNumber(r.m.sharesPer1k, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <p className="mb-3 text-sm font-medium text-text-primary">What the team learned</p>
                <ul className="space-y-3">
                  {reviewRows
                    .filter((r) => hasPostMortem(r.log))
                    .slice(0, 8)
                    .map((r) => (
                      <li key={r.project.id} className="rounded-lg border border-border-subtle bg-bg-tertiary/30 p-3 text-sm">
                        <p className="text-text-primary">{r.project.title.slice(0, 90)}</p>
                        <p className="mt-1.5 text-text-secondary">
                          <span className="text-success">Worked:</span> {r.log.worked}
                        </p>
                        <p className="mt-1 text-text-secondary">
                          <span className="text-warning">Failed:</span> {r.log.failed}
                        </p>
                        <p className="mt-1 text-text-secondary">
                          <span className="text-text-primary">Next test ({r.log.variable.toLowerCase()}):</span> {r.log.nextTest}
                        </p>
                      </li>
                    ))}
                </ul>
              </div>
            </div>
          )}
        </Card>
      </div>
    </Layout>
  );
}
