import { describe, expect, it } from 'vitest';
import { materialize } from '../../src/data/materialize';
import { defaultSettings, scenarioSchema } from '../../src/data/scenario';
import { DEFAULT_ASSUMPTIONS } from '../../src/domain/project';

const scenario = () => {
  const dataset = materialize('on');
  return { version: 1, settings: defaultSettings(dataset.issues.map((i) => i.family)), assumptions: DEFAULT_ASSUMPTIONS, asOfDay: 295, ...dataset };
};
describe('scenario format', () => {
  it('round trips the full seeded scenario', () => {
    const data = scenario();
    expect(scenarioSchema.parse(JSON.parse(JSON.stringify(data)))).toEqual(data);
  });
  it('rejects invalid records, references, settings and version', () => {
    const data = scenario();
    expect(scenarioSchema.safeParse({ ...data, version: 2 }).success).toBe(false);
    expect(scenarioSchema.safeParse({ ...data, actions: [{ ...data.actions[0], issueId: 'missing' }] }).success).toBe(false);
    expect(scenarioSchema.safeParse({ ...data, assumptions: { ...data.assumptions, scheduleOverlapFactor: 2 } }).success).toBe(false);
    expect(scenarioSchema.safeParse({ ...data, settings: { ...data.settings, milestones: [] } }).success).toBe(false);
  });
});
