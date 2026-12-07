import { useState } from 'react';
import { Card } from '../components/ui';
import { useStore } from '../data/store';

const steps = [
  { day: 275, title: '1. Requirement and failed test', description: 'The fictional project requires a 15-minute battery test. The initial result was 10 minutes; open the issue to inspect the requirement and evidence.' },
  { day: 295, title: '2. Root cause and corrective action', description: 'The issue links storage controls to the failure. Open the issue to see the investigation and actions. Complete corrective work before recording a retest.' },
  { day: 314, title: '3. Retest and evidence', description: 'The scripted retest shows 16 minutes and linked evidence. A failed or missing retest cannot satisfy the verification gate.' },
  { day: 315, title: '4. Verification and handover', description: 'After verification, the UPS handover item is ready. This is one equipment item—not certification of the facility; deferred items remain separately identified.' },
  { day: 315, title: '5. Learning', description: 'The receiving and storage lesson feeds a future project plan. It is not proof of actual avoided incidents.' },
];

export function GuideView() {
  const [index, setIndex] = useState(0);
  const setDay = useStore((s) => s.setAsOfDay);
  const issue = useStore((s) => s.issues.find((item) => item.id === 'I-017'));
  const step = steps[index];
  const open = () => { setDay(step.day); window.location.hash = index === 4 ? '/learning' : '/issue/I-017'; };
  return <div className="view"><h1>Guided UPS walkthrough</h1>
    <p className="muted">A fictional, project-specific example. Opening a step changes the project day but does not reset or modify your records. If you have edited the issue, actual results may differ from the scripted description.</p>
    <Card title={step.title}><p>{step.description}</p><p>Project day {step.day} · Step {index + 1} of {steps.length}</p>
      <button className="btn" type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous</button>{' '}
      <button className="btn" type="button" disabled={index === steps.length - 1} onClick={() => setIndex(index + 1)}>Next</button>{' '}
      <button className="btn primary" type="button" disabled={!issue} onClick={open}>{index === 4 ? 'Open learning' : 'Open UPS issue'}</button>
      {!issue ? <p role="alert">This scenario has no I-017 issue. Restore the demo data to use this walkthrough.</p> : null}
      {issue && issue.source !== 'seed' ? <p>Current issue records may differ from the scripted walkthrough.</p> : null}
    </Card>
  </div>;
}
