import { create } from 'zustand';
import { DEFAULT_AS_OF_DAY, DEFAULT_ASSUMPTIONS, PROJECT_LENGTH_DAYS } from '../domain/project';
import { actionDone, latestTestAttempt, statusAt, testPassed } from '../domain/metrics';
import type { Action, Assumptions, Dataset, Issue, Lesson, RootCause, Severity, SystemId } from '../domain/types';
import { materialize } from './materialize';
import { defaultSettings, scenarioSchema, settingsSchema, type ProjectSettings, type ScenarioFile } from './scenario';

const STORAGE_KEY = 'quality-loop-mvp-v1';

export interface NewIssueInput {
  title: string;
  description: string;
  family: string;
  system: SystemId;
  hall: 'A' | 'B' | 'Site';
  severity: Severity;
  introducedPhase: Issue['introducedPhase'];
  owner: string;
  estimatedLaborUsd: number;
}

interface Persisted extends Dataset {
  asOfDay: number;
  assumptions: Assumptions;
  settings: ProjectSettings;
}

interface StoreState extends Persisted {
  setAsOfDay: (day: number) => void;
  setAssumptions: (a: Assumptions) => void;
  resetAssumptions: () => void;
  resetAll: () => void;
  setSettings: (settings: ProjectSettings) => void;
  importScenario: (scenario: ScenarioFile) => void;
  createIssue: (input: NewIssueInput) => string;
  triageIssue: (id: string, owner: string, severity: Severity) => void;
  recordRootCause: (id: string, rc: RootCause) => void;
  addAction: (issueId: string, kind: Action['kind'], title: string, owner: string, dueInDays: number) => void;
  completeAction: (actionId: string) => void;
  recordRetest: (issueId: string, durationMinutes: number, evidence: string) => { ok: boolean; reason?: string };
  verifyIssue: (id: string, note: string, effective: boolean) => { ok: boolean; reason?: string };
  addLesson: (issueId: string, title: string, summary: string) => void;
}

const clampDay = (d: number): number => Math.max(0, Math.min(PROJECT_LENGTH_DAYS, Math.round(d)));

const initial = (): Persisted => {
  const dataset = materialize('on');
  return { ...dataset, asOfDay: DEFAULT_AS_OF_DAY, assumptions: DEFAULT_ASSUMPTIONS,
    settings: defaultSettings(dataset.issues.map((issue) => issue.family)) };
};

const load = (): Persisted => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return initial();
    const p = JSON.parse(raw) as Persisted;
    if (!Array.isArray(p.issues) || !Array.isArray(p.actions) || !Array.isArray(p.lessons)) return initial();
    const defaults = initial();
    return {
      ...defaults, ...p, settings: settingsSchema.safeParse(p.settings).success ? p.settings : defaults.settings,
      issues: p.issues.map((issue) => {
        const seed = defaults.issues.find((item) => item.id === issue.id && item.templateId === issue.templateId);
        return !p.settings && issue.templateId === 'T17' && !issue.commissioningTest && seed?.commissioningTest
          ? { ...issue, commissioningTest: seed.commissioningTest, lessonId: issue.lessonId ?? seed.lessonId } : issue;
      }),
      lessons: p.settings || p.lessons.some((lesson) => lesson.id === 'L06') || !p.issues.some((issue) => issue.templateId === 'T17')
        ? p.lessons : [...p.lessons, ...defaults.lessons.filter((lesson) => lesson.id === 'L06')],
    };
  } catch {
    return initial();
  }
};

const patchIssue = (issues: Issue[], id: string, patch: Partial<Issue>): Issue[] =>
  issues.map((i) => (i.id === id ? { ...i, ...patch } : i));

export const useStore = create<StoreState>((set, get) => ({
  ...load(),
  setAsOfDay: (day) => set({ asOfDay: clampDay(day) }),
  setAssumptions: (assumptions) => set({ assumptions }),
  resetAssumptions: () => set({ assumptions: DEFAULT_ASSUMPTIONS }),
  resetAll: () => set(initial()),
  setSettings: (settings) => set({ settings: settingsSchema.parse(settings) }),
  importScenario: (scenario) => {
    const state = scenarioSchema.parse(scenario);
    const persisted: Persisted = { settings: state.settings, assumptions: state.assumptions, asOfDay: state.asOfDay,
      issues: state.issues, actions: state.actions, lessons: state.lessons };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    set(persisted);
  },

  createIssue: (input) => {
    const { issues, asOfDay } = get();
    let n = 1;
    while (issues.some((i) => i.id === `U-${String(n).padStart(3, '0')}`)) n++;
    const id = `U-${String(n).padStart(3, '0')}`;
    const labor = Math.max(0, input.estimatedLaborUsd);
    const issue: Issue = {
      id,
      title: input.title,
      description: input.description,
      family: input.family,
      system: input.system,
      hall: input.hall,
      severity: input.severity,
      introducedPhase: input.introducedPhase,
      owner: input.owner,
      reportedDay: asOfDay,
      evidence: [],
      baseCost: { rework_labor: labor, materials: Math.round(labor * 0.3), retest: Math.round(labor * 0.2) },
      delayWeight: input.severity === 'critical' ? 1 : input.severity === 'high' ? 0.8 : input.severity === 'medium' ? 0.4 : 0.2,
      source: 'user',
    };
    set({ issues: [...issues, issue] });
    return id;
  },

  triageIssue: (id, owner, severity) => {
    const { issues, asOfDay } = get();
    const i = issues.find((x) => x.id === id);
    if (!i || i.reportedDay > asOfDay) return;
    set({ issues: patchIssue(issues, id, { owner, severity, triagedDay: asOfDay }) });
  },

  recordRootCause: (id, rc) => {
    const { issues, asOfDay } = get();
    const i = issues.find((x) => x.id === id);
    if (!i || i.triagedDay === undefined || i.triagedDay > asOfDay) return;
    set({ issues: patchIssue(issues, id, { rootCause: rc, rootCauseDay: asOfDay }) });
  },

  addAction: (issueId, kind, title, owner, dueInDays) => {
    const { actions, asOfDay, issues } = get();
    const i = issues.find((x) => x.id === issueId);
    if (!i || i.reportedDay > asOfDay) return;
    let n = 1;
    while (actions.some((a) => a.id === `${issueId}-A${n}`)) n++;
    const action: Action = {
      id: `${issueId}-A${n}`, issueId, kind, title, owner, createdDay: asOfDay, dueDay: asOfDay + Math.max(1, dueInDays),
    };
    set({ actions: [...actions, action] });
  },

  completeAction: (actionId) => {
    const { actions, asOfDay } = get();
    set({ actions: actions.map((a) => (a.id === actionId ? { ...a, completedDay: asOfDay } : a)) });
  },

  recordRetest: (issueId, durationMinutes, evidence) => {
    const { issues, actions, asOfDay } = get();
    const issue = issues.find((item) => item.id === issueId);
    if (!issue?.commissioningTest) return { ok: false, reason: 'Commissioning test not found.' };
    const status = statusAt(issue, asOfDay);
    if (status !== 'actions_open' && !(status === 'verified' && !testPassed(issue, asOfDay))) {
      return { ok: false, reason: 'Record the root cause before retesting, or reopen a legacy verification without a passing retest.' };
    }
    const corrective = actions.filter((action) => action.issueId === issueId && action.kind === 'corrective' && action.createdDay <= asOfDay);
    if (!corrective.length || corrective.some((action) => !actionDone(action, asOfDay))) {
      return { ok: false, reason: 'Complete the corrective action before retesting.' };
    }
    if (!Number.isFinite(durationMinutes) || durationMinutes < 0 || !evidence.trim()) {
      return { ok: false, reason: 'Enter a non-negative duration and retest evidence.' };
    }
    const latest = latestTestAttempt(issue, asOfDay);
    if (!latest) return { ok: false, reason: 'The initial test must be recorded before a retest.' };
    const attempts = issue.commissioningTest.attempts.filter((attempt) => attempt.day <= asOfDay);
    attempts.push({ day: asOfDay, durationMinutes, evidence: evidence.trim() });
    set({ issues: patchIssue(issues, issueId, {
      commissioningTest: { ...issue.commissioningTest, attempts },
      verifiedDay: undefined, verification: undefined,
    }) });
    return { ok: true };
  },

  verifyIssue: (id, note, effective) => {
    const { issues, actions, asOfDay } = get();
    const i = issues.find((x) => x.id === id);
    if (!i) return { ok: false, reason: 'Issue not found.' };
    if (statusAt(i, asOfDay) !== 'actions_open') return { ok: false, reason: 'Record root cause and actions first.' };
    const mine = actions.filter((a) => a.issueId === id && a.createdDay <= asOfDay);
    if (!mine.some((a) => a.kind === 'corrective')) return { ok: false, reason: 'Add at least one corrective action.' };
    if (mine.some((a) => !actionDone(a, asOfDay))) return { ok: false, reason: 'Complete all actions before verifying.' };
    if (i.commissioningTest && !testPassed(i, asOfDay)) return { ok: false, reason: 'A passing retest is required before verification.' };
    if (i.commissioningTest && !effective) return { ok: false, reason: 'Confirm the fix is effective before verification.' };
    if (i.commissioningTest && !note.trim()) return { ok: false, reason: 'Describe the verification evidence.' };
    set({ issues: patchIssue(issues, id, { verifiedDay: asOfDay, verification: { note, effective } }) });
    return { ok: true };
  },

  addLesson: (issueId, title, summary) => {
    const { issues, lessons } = get();
    const i = issues.find((x) => x.id === issueId);
    if (!i) return;
    let n = 1;
    while (lessons.some((lesson) => lesson.id === `L-${String(n).padStart(2, '0')}U`)) n++;
    const lesson: Lesson = { id: `L-${String(n).padStart(2, '0')}U`, title, summary, family: i.family, sourceIssueId: issueId };
    set({ lessons: [...lessons, lesson], issues: patchIssue(issues, issueId, { lessonId: lesson.id }) });
  },
}));

useStore.subscribe((s) => {
  try {
    const p: Persisted = { issues: s.issues, actions: s.actions, lessons: s.lessons, asOfDay: s.asOfDay, assumptions: s.assumptions, settings: s.settings };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: continue in memory */
  }
});
