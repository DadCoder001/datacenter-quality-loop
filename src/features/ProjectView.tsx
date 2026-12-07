import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useStore } from '../data/store';
import { scenarioSchema, settingsSchema } from '../data/scenario';
import { AssumptionsPanel } from './AssumptionsPanel';
import { Card } from '../components/ui';

export function ProjectView() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const importScenario = useStore((s) => s.importScenario);
  const [draft, setDraft] = useState(settings);
  const [categories, setCategories] = useState(settings.issueCategories.join('\n'));
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const save = (event: FormEvent) => {
    event.preventDefault();
    const result = settingsSchema.safeParse({ ...draft, issueCategories: categories.split('\n').map((x) => x.trim()).filter(Boolean) });
    if (!result.success) { setError(result.error.issues[0].message); setMessage(''); return; }
    setSettings(result.data); setDraft(result.data); setError(''); setMessage('Project settings saved in this browser.');
  };
  const exportFile = () => {
    const { settings: current, assumptions, asOfDay, issues, actions, lessons } = useStore.getState();
    const result = scenarioSchema.safeParse({ version: 1, settings: current, assumptions, asOfDay, issues, actions, lessons });
    if (!result.success) { setError(`Cannot export: ${result.error.issues[0].path.join('.')}: ${result.error.issues[0].message}`); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'quality-loop-scenario.json'; link.click();
    URL.revokeObjectURL(url); setError(''); setMessage('Scenario exported. The file includes issue evidence and may contain sensitive data.');
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('File exceeds the 5 MB limit.'); return; }
    try {
      const parsed = scenarioSchema.safeParse(JSON.parse(await file.text()) as unknown);
      if (!parsed.success) { setError(`Invalid scenario: ${parsed.error.issues[0].path.join('.')}: ${parsed.error.issues[0].message}`); return; }
      if (!window.confirm('Replace all project data in this browser with this scenario? Export a backup first if needed.')) return;
      importScenario(parsed.data); setDraft(parsed.data.settings); setCategories(parsed.data.settings.issueCategories.join('\n'));
      setError(''); setMessage('Scenario imported and current browser data replaced.');
    } catch (e) {
      setError(`Could not read scenario: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  };
  return <div className="view">
    <h1>Project settings and scenarios</h1>
    <p className="muted">Project days and phase boundaries remain fixed at 0–360. Milestones affect forecasts; the OFF baseline and avoided-cost model remain scripted examples.</p>
    <Card title="Project configuration">
      <form className="form" onSubmit={save}>
        <label className="field wide"><span>Project name</span><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        {draft.milestones.map((m, i) => <div key={m.id} className="field wide">
          <label>Milestone {m.id} name <input value={m.name} onChange={(e) => setDraft({ ...draft, milestones: draft.milestones.map((x, n) => n === i ? { ...x, name: e.target.value } : x) })} /></label>
          <label>Planned day <input type="number" min="0" max="360" value={m.plannedDay} onChange={(e) => setDraft({ ...draft, milestones: draft.milestones.map((x, n) => n === i ? { ...x, plannedDay: e.target.value === '' ? NaN : Number(e.target.value) } : x) })} /></label>
        </div>)}
        <label className="field wide"><span>Suggested issue categories (one per line)</span><textarea rows={5} value={categories} onChange={(e) => setCategories(e.target.value)} /></label>
        <div className="form-actions wide"><button className="btn primary" type="submit">Save project settings</button></div>
      </form>
    </Card>
    <AssumptionsPanel />
    <Card title="Save or restore scenario">
      <p>Export includes project settings, assumptions, issues, actions, lessons and test evidence. Use fictional or anonymized data; files are not encrypted.</p>
      <button className="btn" type="button" onClick={exportFile}>Export scenario</button>{' '}
      <label className="field"><span>Import scenario JSON</span><input type="file" accept=".json,application/json" onChange={importFile} /></label>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert" className="error">{error}</p> : null}
    </Card>
  </div>;
}
