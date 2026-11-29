// The two sections at the top of Trends: "Editing style" and "Audio & sound effects". Each one opens with a quick
// you-vs-trending check (measured), then a short list of things to try, one line each, with buttons to preview the
// change on your clip or open it in the Editor. The reasons hide behind "Why?", so the page stays short.
import { useState } from 'react';
import Icon from '../../../components/ui/Icon';
import { concise } from '../trendsView';
import { clock } from './trendMetrics';

// Which section each kind of AI suggestion goes in, its short name and icon
const KINDS = {
  pause_removal: ['edit', 'Cut faster', 'scissors'],
  hook: ['edit', 'Start with your best moment', 'star'],
  punch_in: ['edit', 'Zoom in on the big reactions', 'target'],
  broll: ['edit', 'Add cutaway shots', 'film'],
  captions: ['edit', 'Make the captions pop', 'captions'],
  music: ['audio', 'Add music & sounds', 'headphones'],
};

/** One you-vs-trending check: a label, both values and a plain verdict. tone: 'good', 'warn' or null (not measured). */
function Check({ label, you, trend, tone, verdict }) {
  return <li className={`ta-check ta-check-${tone || 'plain'}`}>
    <span className="ta-check-label">{label}</span>
    <span className="ta-check-values"><b>{you ?? '–'}</b>{trend != null && <><i>vs</i><span>{trend}</span></>}</span>
    {verdict && <span className="ta-check-verdict"><Icon name={tone === 'good' ? 'checkCircle' : 'alert'} /> {verdict}</span>}
  </li>;
}

/** One thing to try: an icon, a short name, one line, and buttons. item.suggestion (from the AI) can be previewed. */
function Idea({ item, n, onSeek, onOpenEditor, canPreview, previewing, onPreview, done }) {
  const [why, setWhy] = useState(false);
  const s = item.suggestion;
  return <li className={`ta-idea${done ? ' is-done' : ''}`}>
    <span className="ta-idea-icon" aria-hidden="true"><Icon name={done ? 'check' : item.icon} /></span>
    <div className="ta-idea-body">
      <h4><span className="ta-idea-no">{n}</span>{item.title}
        {item.range && <button type="button" className="ta-stamp" onClick={() => onSeek(item.range[0])} aria-label={`Play your edit from ${clock(item.range[0])}`}><Icon name="play" /> {clock(item.range[0])}</button>}</h4>
      <p>{item.line}</p>
      {why && item.why && <p className="ta-idea-why">{item.why}</p>}
    </div>
    <div className="ta-idea-actions">
      {done ? <span className="ta-safe"><Icon name="check" /> Added</span>
        : s && canPreview && !s.unavailable_reason
          ? <button type="button" className="btn btn-small btn-primary" onClick={() => onPreview(s)} disabled={previewing != null} aria-haspopup="dialog">
            <Icon name="sparkles" /> {previewing === s.index ? 'Preparing…' : 'Preview'}</button>
          : null}
      <button type="button" className="btn btn-small" onClick={() => onOpenEditor(item.range?.[0])}><Icon name="pencil" /> Editor</button>
      {item.why && <button type="button" className="ta-why-toggle" aria-expanded={why} onClick={() => setWhy(w => !w)}>Why?</button>}
    </div>
  </li>;
}

/** A section: title, the checks, then the ideas (or a line saying nothing needs changing). */
function Section({ id, icon, title, checks, ideas, empty, ...rest }) {
  return <section className="ta-section ta-part" aria-labelledby={id}>
    <header className="ta-part-head"><span className="ta-part-icon" aria-hidden="true"><Icon name={icon} /></span><h2 id={id} className="ta-big-title">{title}</h2></header>
    <ul className="ta-checks">{checks.map(c => <Check key={c.label} {...c} />)}</ul>
    {ideas.length
      ? <ol className="ta-ideas">{ideas.map((item, i) => <Idea key={item.key} item={item} n={i + 1} done={item.suggestion && rest.accepted.includes(item.suggestion.index)} {...rest} />)}</ol>
      : <p className="ta-all-good"><Icon name="checkCircle" /> {empty}</p>}
  </section>;
}

/** The AI's suggestions as short ideas, sorted into the two sections */
function fromSuggestions(suggestions, part) {
  return suggestions.filter(s => (KINDS[s.technique]?.[0] || 'edit') === part).map(s => {
    const [, title, icon] = KINDS[s.technique] || ['edit', s.title, 'sparkles'];
    return { key: `ai-${s.index}`, title, icon, line: concise(s.shortText, 120, 1), why: concise(s.benefit || s.observed, 200, 2), range: s.range, suggestion: s };
  });
}

/**
 * Both sections.
 *   m - what was measured: { you/trend shot length, paceSlow, firstCut, fastOpen, loud, refLoud, loudGap, hasMusic, sfx, conflicts }
 *   suggestions - the AI's (from TrendAnalysis), with range/observed filled in
 *   the rest - passed to each idea (preview, open in Editor, seek, accepted)
 */
export default function TrendSections({ m, suggestions, ...rest }) {
  const editIdeas = fromSuggestions(suggestions, 'edit');
  if (m.paceSlow && !editIdeas.some(i => i.suggestion?.technique === 'pause_removal')) {
    editIdeas.unshift({ key: 'pace', title: 'Cut faster', icon: 'scissors', line: `Trending videos change shot every ${m.trendShot}. Trim pauses or cut between angles.`, why: null });
  }
  if (m.firstCut != null && m.firstCut > 3 && !editIdeas.some(i => i.suggestion?.technique === 'hook')) {
    editIdeas.push({ key: 'open', title: 'Start with your best moment', icon: 'star', line: 'Something should happen in the first 3 seconds: a cut, a line or a reaction.', why: null });
  }

  const audioIdeas = fromSuggestions(suggestions, 'audio');
  if (!m.hasMusic && !audioIdeas.length) {
    audioIdeas.push({ key: 'music', title: 'Add music under it', icon: 'headphones', line: 'A quiet music bed keeps the energy up between lines.', why: null });
  }
  // (not when the AI's own idea already talks about sound effects)
  const aiSaysSfx = audioIdeas.some(i => /whoosh|sound effect|sfx|\bhits?\b|riser|swoosh/i.test(i.suggestion?.shortText || ''));
  if (m.sfx === 0 && !aiSaysSfx) {
    audioIdeas.push({ key: 'sfx', title: 'Add sound effects', icon: 'volume', line: 'A whoosh on a cut or a hit on a big reaction makes moments land.', why: null });
  }
  if (m.conflicts > 0) {
    audioIdeas.push({ key: 'duck', title: 'Lower the music under speech', icon: 'mute', line: 'The music covers what people say in places. Turn it down there.', why: null });
  }
  if (m.loudGap != null && m.loudGap > 3) {
    audioIdeas.push({ key: 'loud', title: 'Turn it up', icon: 'volume', line: `Trending videos are about ${Math.round(m.loudGap)} dB louder. Raise the voice or the music.`, why: null });
  }

  const editChecks = [
    { label: 'Pace', you: m.youShot ? `a shot every ${m.youShot}` : null, trend: m.trendShot, tone: m.paceSlow == null ? null : m.paceSlow ? 'warn' : 'good', verdict: m.paceSlow == null ? null : m.paceSlow ? 'Slower' : 'On trend' },
    { label: 'Opening', you: m.firstCut != null ? `first cut ${m.firstCutText}` : null, trend: m.fastOpen, tone: m.firstCut == null ? null : m.firstCut <= 3 ? 'good' : 'warn', verdict: m.firstCut == null ? null : m.firstCut <= 3 ? 'Fast' : 'Slow' },
  ];
  const audioChecks = [
    { label: 'Loudness', you: m.loud != null ? `${Math.round(m.loud)} dB` : null, trend: m.refLoud != null ? `${Math.round(m.refLoud)} dB` : null, tone: m.loudGap == null ? null : m.loudGap > 3 ? 'warn' : 'good', verdict: m.loudGap == null ? null : m.loudGap > 3 ? 'Quieter' : 'On trend' },
    { label: 'Music', you: m.hasMusic ? 'Yes' : 'None', tone: m.hasMusic ? 'good' : 'warn', verdict: m.hasMusic ? 'Added' : 'Missing' },
    { label: 'Sound effects', you: m.sfx ? String(m.sfx) : 'None', tone: m.sfx ? 'good' : 'warn', verdict: m.sfx ? 'Added' : 'Missing' },
  ];

  return <>
    <Section id="ta-edit-title" icon="scissors" title="Editing style" checks={editChecks} ideas={editIdeas.slice(0, 4)}
      empty="Your editing already matches what’s trending." {...rest} />
    <Section id="ta-audio-title" icon="headphones" title="Audio & sound effects" checks={audioChecks} ideas={audioIdeas.slice(0, 4)}
      empty="Your sound already matches what’s trending." {...rest} />
  </>;
}
