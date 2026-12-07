import { z } from 'zod';
import { MILESTONES, PROJECT_LENGTH_DAYS, PROJECT_NAME } from '../domain/project';

const nonempty = z.string().trim().min(1).max(500);
const day = z.number().int().min(0).max(PROJECT_LENGTH_DAYS);
const money = z.number().finite().min(0);
const phase = z.enum(['design', 'site', 'construction', 'commissioning', 'handover']);
const phaseValues = z.object({ design: money, site: money, construction: money, commissioning: money, handover: money }).strict();
const assumptions = z.object({
  costMultiplier: phaseValues, delayDaysPerPhase: phaseValues, delayCostPerDayUsd: money,
  scheduleOverlapFactor: z.number().finite().min(0).max(1), atRiskSlipDays: money,
}).strict();
const milestone = z.object({ id: nonempty, name: nonempty, phase, plannedDay: day }).strict();
export const settingsSchema = z.object({
  name: nonempty,
  milestones: z.array(milestone).length(MILESTONES.length),
  issueCategories: z.array(nonempty).min(1).max(100),
}).strict().superRefine((settings, ctx) => {
  settings.milestones.forEach((item, index) => {
    if (item.id !== MILESTONES[index].id || item.phase !== MILESTONES[index].phase ||
        (index > 0 && item.plannedDay < settings.milestones[index - 1].plannedDay)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['milestones', index], message: 'Keep milestone IDs and phases in order and planned days nondecreasing.' });
    }
  });
  if (new Set(settings.issueCategories.map((x) => x.toLowerCase())).size !== settings.issueCategories.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['issueCategories'], message: 'Categories must be unique.' });
  }
});
const issue = z.object({
  id: nonempty, templateId: nonempty.optional(), title: nonempty, description: z.string().max(10000), family: nonempty,
  system: z.enum(['structure', 'electrical', 'cooling', 'fire', 'controls', 'whitespace', 'site', 'operations']),
  hall: z.enum(['A', 'B', 'Site']), severity: z.enum(['critical', 'high', 'medium', 'low']), introducedPhase: phase,
  owner: nonempty, reportedDay: day, triagedDay: day.optional(), rootCauseDay: day.optional(),
  verifiedDay: z.number().int().min(0).optional(), evidence: z.array(z.string().max(10000)).max(1000),
  rootCause: z.object({ whys: z.array(z.string().max(10000)).max(20), rootCause: z.string().max(10000) }).strict().optional(),
  verification: z.object({ note: z.string().max(10000), effective: z.boolean() }).strict().optional(),
  commissioningTest: z.object({
    requirement: nonempty, minimumMinutes: money,
    attempts: z.array(z.object({ day, durationMinutes: money, evidence: nonempty }).strict()).max(1000),
  }).strict().optional(),
  baseCost: z.object({ rework_labor: money, materials: money, retest: money }).strict(),
  delayWeight: money, lessonId: nonempty.optional(), source: z.enum(['seed', 'user']),
}).strict();
const action = z.object({
  id: nonempty, issueId: nonempty, kind: z.enum(['corrective', 'preventative']), title: nonempty, owner: nonempty,
  createdDay: day, dueDay: z.number().int().min(0), completedDay: day.optional(),
}).strict();
const lesson = z.object({ id: nonempty, title: nonempty, summary: z.string().max(10000), family: nonempty, sourceIssueId: nonempty }).strict();
export const scenarioSchema = z.object({
  version: z.literal(1), settings: settingsSchema, assumptions, asOfDay: day,
  issues: z.array(issue).max(10000), actions: z.array(action).max(50000), lessons: z.array(lesson).max(10000),
}).strict().superRefine((data, ctx) => {
  const ids = new Set(data.issues.map((item) => item.id));
  for (const [name, items] of [['issues', data.issues], ['actions', data.actions], ['lessons', data.lessons]] as const) {
    if (new Set(items.map((item) => item.id)).size !== items.length) ctx.addIssue({ code: 'custom', path: [name], message: 'IDs must be unique.' });
  }
  data.actions.forEach((item, i) => {
    if (!ids.has(item.issueId) || item.dueDay < item.createdDay || (item.completedDay !== undefined && item.completedDay < item.createdDay))
      ctx.addIssue({ code: 'custom', path: ['actions', i], message: 'Invalid issue reference or action dates.' });
  });
  data.lessons.forEach((item, i) => {
    if (!ids.has(item.sourceIssueId)) ctx.addIssue({ code: 'custom', path: ['lessons', i], message: 'Unknown source issue.' });
  });
  data.issues.forEach((item, i) => {
    if ((item.triagedDay !== undefined && item.triagedDay < item.reportedDay) ||
        (item.rootCauseDay !== undefined && item.rootCauseDay < (item.triagedDay ?? item.reportedDay)) ||
        (item.verifiedDay !== undefined && item.verifiedDay < (item.rootCauseDay ?? item.triagedDay ?? item.reportedDay)) ||
        (item.lessonId && !data.lessons.some((l) => l.id === item.lessonId && l.sourceIssueId === item.id)) ||
        item.commissioningTest?.attempts.some((attempt, index, attempts) => attempt.day < item.reportedDay || (index > 0 && attempt.day < attempts[index - 1].day))) {
      ctx.addIssue({ code: 'custom', path: ['issues', i], message: 'Invalid lifecycle dates, lesson reference, or test history.' });
    }
  });
});
export type ScenarioFile = z.infer<typeof scenarioSchema>;
export type ProjectSettings = z.infer<typeof settingsSchema>;
export const defaultSettings = (families: string[]): ProjectSettings => ({
  name: PROJECT_NAME, milestones: MILESTONES.map((item) => ({ ...item })),
  issueCategories: [...new Set(families)].sort(),
});
