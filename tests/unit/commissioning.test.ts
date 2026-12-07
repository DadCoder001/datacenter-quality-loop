import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../../src/data/store';
import { latestTestAttempt, statusAt, testPassed } from '../../src/domain/metrics';

const issue = () => useStore.getState().issues.find((item) => item.id === 'I-017')!;

beforeEach(() => {
  useStore.getState().resetAll();
  useStore.getState().setAsOfDay(295);
});

describe('UPS commissioning example', () => {
  it('reveals only attempts and verification available on the selected day', () => {
    expect(latestTestAttempt(issue(), 274)).toBeUndefined();
    expect(latestTestAttempt(issue(), 295)?.durationMinutes).toBe(10);
    expect(testPassed(issue(), 313)).toBe(false);
    expect(testPassed(issue(), 314)).toBe(true);
    expect(statusAt(issue(), 314)).toBe('actions_open');
    expect(statusAt(issue(), 315)).toBe('verified');
  });

  it('requires corrective work, evidence and a passing retest before verification', () => {
    const state = useStore.getState();
    expect(state.recordRetest('I-017', 16, 'Retest')).toEqual({ ok: false, reason: 'Complete the corrective action before retesting.' });
    state.completeAction('I-017-A1');
    state.completeAction('I-017-A2');
    expect(state.recordRetest('I-017', NaN, 'Retest').ok).toBe(false);
    expect(state.recordRetest('I-017', 16, '').ok).toBe(false);
    expect(state.verifyIssue('I-017', 'Evidence', true).ok).toBe(false);
    expect(state.recordRetest('I-017', 12, 'Failed retest report').ok).toBe(true);
    expect(state.verifyIssue('I-017', 'Evidence', true).ok).toBe(false);
    expect(state.recordRetest('I-017', 16, 'Passing retest report').ok).toBe(true);
    expect(state.verifyIssue('I-017', 'Evidence', false).ok).toBe(false);
    expect(state.verifyIssue('I-017', '', true).ok).toBe(false);
    expect(state.verifyIssue('I-017', 'Evidence', true).ok).toBe(true);
    expect(testPassed(issue(), 294)).toBe(false);
    expect(testPassed(issue(), 295)).toBe(true);
    expect(statusAt(issue(), 295)).toBe('verified');
    expect(useStore.getState().lessons.find((lesson) => lesson.id === issue().lessonId)?.sourceIssueId).toBe('I-017');
  });

  it('discards the scripted future pass and closure after an actual failed retest', () => {
    const state = useStore.getState();
    state.completeAction('I-017-A1');
    expect(state.recordRetest('I-017', 12, 'Failed retest').ok).toBe(true);
    expect(testPassed(issue(), 360)).toBe(false);
    expect(statusAt(issue(), 360)).toBe('actions_open');
  });
});
