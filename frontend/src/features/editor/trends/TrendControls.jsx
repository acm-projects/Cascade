import { useState } from 'react';
import Icon from '../../../components/ui/Icon';

// What kind of video this is. Each choice searches YouTube Shorts for that kind (the searches live in the backend).
export const TOPICS = [
  ['podcast / interview', 'Podcast / interview'], ['travel vlog', 'Travel vlog'], ['comedy / skit', 'Comedy / skit'],
  ['talking head / explainer', 'Talking head / explainer'], ['food / cooking', 'Food / cooking'],
  ['fitness / lifestyle', 'Fitness / lifestyle'], ['gaming', 'Gaming'], ['tech / product review', 'Tech / product review'],
];

const clipKey = x => `${x.job_id}:${x.clip_index}`;
const YOUTUBE_LINK = /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|live\/))[\w-]{11}/;

/** The white card at the top of Trend Analysis: which clip, what kind of video, extra reference links, and Analyze.
 *  The reference links themselves live in the parent (they're sent with the next Analyze). */
export default function TrendControls({ clip, clips, onSelectClip, choice, onChoice, topic, onTopic, links, onLinks, running, finished, canAnalyze, onAnalyze }) {
  const [adding, setAdding] = useState(false);
  const [linkDraft, setLinkDraft] = useState(''), [linkError, setLinkError] = useState('');

  function addLink(e) {
    e.preventDefault();
    const value = linkDraft.trim();
    if (!YOUTUBE_LINK.test(value)) { setLinkError('Paste a YouTube video or Shorts link.'); return; }
    if (links.length >= 3) { setLinkError('You can add up to 3 references.'); return; }
    onLinks(l => (l.includes(value) ? l : [...l, value])); setLinkDraft(''); setLinkError(''); setAdding(false);
  }

  return <div className="ta-controls">
    <form id="ta-analyze" className="ta-fields" onSubmit={e => { e.preventDefault(); onAnalyze(); }}>
      <label className="ta-field"><span>Edited video</span>
        <select value={clipKey(clip)} onChange={e => onSelectClip?.(clips.find(x => clipKey(x) === e.target.value))} disabled={!onSelectClip || clips.length < 2}>
          {(clips.length ? clips : [clip]).map((x, i) => <option key={clipKey(x)} value={clipKey(x)}>{i + 1}. {x.title || 'Clip'}</option>)}
        </select></label>
      <label className="ta-field"><span>Type of video</span>
        <select value={choice} onChange={e => onChoice(e.target.value)}>
          <option value="">Detect from my clip</option>
          {TOPICS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          <option value="other">Other…</option>
        </select></label>
      {choice === 'other' && <label className="ta-field ta-field-wide"><span>What to search for</span>
        <input value={topic} onChange={e => onTopic(e.target.value)} maxLength={160} placeholder="e.g. street food tour, wedding speech" /></label>}
    </form>

    {adding && <form className="ta-add" onSubmit={addLink}>
      <label htmlFor="ta-link">Paste a YouTube link</label>
      <div><input id="ta-link" value={linkDraft} onChange={e => setLinkDraft(e.target.value)} placeholder="https://youtube.com/shorts/…" autoFocus />
        <button type="submit" className="btn btn-small">Add</button></div>
      {linkError && <small role="alert" className="ta-error">{linkError}</small>}
      <small className="ta-muted"><Icon name="alert" /> Uploading a reference file isn’t available yet — links only.</small>
    </form>}

    {links.length > 0 && <ul className="ta-chips" aria-label="References you added">{links.map(l => <li key={l}>{l.replace(/^https?:\/\/(www\.)?/, '').slice(0, 38)}
      <button type="button" aria-label={`Remove ${l}`} onClick={() => onLinks(x => x.filter(y => y !== l))}><Icon name="close" /></button></li>)}
      <li className="ta-chips-note">Used on the next Analyze</li></ul>}

    <div className="ta-control-actions">
      <button type="button" className="btn btn-small" onClick={() => setAdding(a => !a)} aria-expanded={adding}><Icon name="plus" /> Add reference</button>
      <button type="submit" form="ta-analyze" className="btn btn-small btn-primary" disabled={running || !canAnalyze}><Icon name="sparkles" /> {running ? 'Analyzing…' : finished ? 'Analyze again' : 'Analyze'}</button>
    </div>
  </div>;
}
