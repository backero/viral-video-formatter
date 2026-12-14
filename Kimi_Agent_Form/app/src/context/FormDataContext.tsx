import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';

export interface NuggetOption {
  title: string;
  whyItWorks: string;
  point: string;
  whyTheyCare: string;
  proof: string;
}

export interface SceneBeat {
  sceneNum: number;
  name: string;
  timingStart: number;
  timingEnd: number;
  duration: number;
  dialogue: string;
  action: string;
  camera: { shot: string; angle: string; movement: string };
  actor: { expression: string; energy: number; pace: string };
  visual: string;
  audio: string;
  editMarkers: { time: string; event: string }[];
}

export interface ResearchKeyword { term: string; source: string; variant: string }
export interface ResearchPhrase { text: string; where: string }
export interface ResearchReference { url: string; why: string }
export interface ResearchLogRow { source: string; saw: string; phrase: string; emotion: string; idea: string }
export interface OwnIdea { text: string; from: string; scores: boolean[] }
export interface IdeaChallenge {
  ideas: { index: number; questions: string[]; vague: string[]; evidence: string }[];
  researchGaps: string[];
  weakestIndex: number | null;
  weakestReason: string;
}

export interface Phase7Log {
  url: string;
  publishedAt: string;
  platform: string;
  lengthSec: string;
  views: string;
  hold: string;
  avgWatch: string;
  shares: string;
  saves: string;
  searchPct: string;
  baseline: string;
  hookWorked: string;
  dropoff: string;
  whoCame: string;
  worked: string;
  failed: string;
  variable: string;
  nextTest: string;
  lastTestResult: string;
  loggedAt: number | null;
}

export const emptyPhase7 = (): Phase7Log => ({
  url: '', publishedAt: '', platform: '', lengthSec: '',
  views: '', hold: '', avgWatch: '', shares: '', saves: '', searchPct: '', baseline: '',
  hookWorked: '', dropoff: '', whoCame: '', worked: '', failed: '',
  variable: '', nextTest: '', lastTestResult: '', loggedAt: null,
});

export interface ScreenplayFix {
  checkId: string;
  field: string;
  before: string;
  after: string;
}

export interface FormData {
  // Video Identity
  date: string;
  creator: string;
  actor: string;
  company: string;
  platform: string;
  estimatedLength: string;
  aspectRatio: string;
  actorCount: string;
  language: string;
  // Research
  research: string;
  // AI-extracted nuggets (real API response lives here)
  nuggetOptions: NuggetOption[] | null;
  selectedNuggetIndex: number | null;
  // Topic — Forced Format
  niche: string;
  subNiche: string;
  thePoint: string;
  whyTheyCare: string;
  theProof: string;
  // Value Delivery
  actionableTakeaway: string;
  whyNugget: string;
  timeToValue: string;
  contentStyle: string;
  selfChecks: Record<string, string>;
  validationChecks: Record<string, boolean>;
  // Reference Video
  refUrl: string;
  copyElement: string;
  copyDescription: string;
  // AI-generated screenplay (Phase 3 output, consumed by Phase 4/5)
  screenplay: SceneBeat[] | null;
  // Final applied Phase 4 fixes, displayed with the screenplay in Phase 5.
  screenplayFixes: Record<number, ScreenplayFix[]>;
  // Which saved project this session corresponds to (null until first save)
  projectId: string | null;
  // Phase 2 — Structure (content type, format/structure combo, CTA, hook edits)
  phase2ContentType: string;
  phase2Platform: string;
  phase2SelectedCombo: string | null;
  phase2CtaText: string;
  phase2Hooks: Record<string, { status: string; content: string; rating: string; visualQuality?: string }> | null;
  // Phase 0 — Research Lab (research + own ideas before Phase 1)
  p0Audience: string;
  p0Mindset: string;
  p0Intent: string;
  p0Keywords: ResearchKeyword[];
  p0Phrases: ResearchPhrase[];
  p0References: ResearchReference[];
  p0Log: ResearchLogRow[];
  p0Ideas: OwnIdea[];
  p0Challenge: IdeaChallenge | null;
  p0Picked: number | null;
  // Phase 7 — Learn (results and post-mortem after publishing)
  p7: Phase7Log;
  // Set when this session was loaded from (or has been saved to) a share link —
  // lets "Save & Share" update that same link instead of minting a new one
  // every time, so collaborators editing from the shared link save back to it.
  sharedContentId: string | null;
}

interface FormDataContextValue {
  data: FormData;
  updateData: (patch: Partial<FormData>) => void;
  resetData: () => void;
  loadData: (fullData: FormData) => void;
}

const STORAGE_KEY = 'viralform_data';

const defaultData: FormData = {
  date: '',
  creator: '',
  actor: '',
  company: '',
  platform: '',
  estimatedLength: '',
  aspectRatio: '9:16',
  actorCount: '1',
  language: 'EN',
  research: '',
  nuggetOptions: null,
  selectedNuggetIndex: null,
  niche: '',
  subNiche: '',
  thePoint: '',
  whyTheyCare: '',
  theProof: '',
  actionableTakeaway: '',
  whyNugget: '',
  timeToValue: '',
  contentStyle: '',
  selfChecks: {},
  validationChecks: {},
  refUrl: '',
  copyElement: '',
  copyDescription: '',
  screenplay: null,
  screenplayFixes: {},
  projectId: null,
  phase2ContentType: '',
  phase2Platform: '',
  phase2SelectedCombo: null,
  phase2CtaText: '',
  phase2Hooks: null,
  p0Audience: '',
  p0Mindset: '',
  p0Intent: '',
  p0Keywords: Array.from({ length: 3 }, () => ({ term: '', source: '', variant: '' })),
  p0Phrases: Array.from({ length: 5 }, () => ({ text: '', where: '' })),
  p0References: Array.from({ length: 3 }, () => ({ url: '', why: '' })),
  p0Log: Array.from({ length: 10 }, () => ({ source: '', saw: '', phrase: '', emotion: '', idea: '' })),
  p0Ideas: Array.from({ length: 10 }, () => ({ text: '', from: '', scores: [false, false, false, false, false] })),
  p0Challenge: null,
  p0Picked: null,
  p7: emptyPhase7(),
  sharedContentId: null,
};

const FormDataContext = createContext<FormDataContextValue | undefined>(undefined);

export function FormDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<FormData>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? { ...defaultData, ...JSON.parse(saved) } : defaultData;
    } catch {
      return defaultData;
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data]);

  const updateData = (patch: Partial<FormData>) => {
    setData((prev) => ({ ...prev, ...patch }));
  };

  const resetData = () => {
    setData(defaultData);
    localStorage.removeItem(STORAGE_KEY);
  };

  const loadData = (fullData: FormData) => {
    // Merge defaults so projects saved before new phases existed still have every field.
    setData({ ...defaultData, ...fullData });
  };

  return (
    <FormDataContext.Provider value={{ data, updateData, resetData, loadData }}>
      {children}
    </FormDataContext.Provider>
  );
}

export function useFormData() {
  const ctx = useContext(FormDataContext);
  if (!ctx) throw new Error('useFormData must be used within FormDataProvider');
  return ctx;
}
