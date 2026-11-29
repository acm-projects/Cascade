// Trend Analysis: compare your edit with popular videos of the same kind (picked by the AI), see what they share,
// where your edit differs, and preview specific changes. Opens as a window over the Editor (and Export).
//
// Honesty rules this page follows:
//  - Numbers and charts come from measurements (FFmpeg on the files, or your edit's settings).
//  - AI judgments are written observations, never chart data, and never a "virality" score.
//  - Anything we couldn't measure or can't do says so, instead of showing a made-up value.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useApi from '../../../api/useApi';
import Icon from '../../../components/ui/Icon';
import { problemText, same, viewData } from '../trendsView';
import { timelineClock } from '../reelTiming';
import Guide from './TrendGuide';
import Viral from './TrendViral';
import { EditVideo, ReferenceVideo } from './TrendVideos';
import { AudioChart, PacingChart, ShotTimeline } from './TrendCharts';
import { ChangePreview } from './TrendReview';
import TrendSections from './TrendSections';
import usePreview from './usePreview';
import { clock, countWhere, editCues, editFindings, kept, measuredVideo, musicSpans, range, secs } from './trendMetrics';
import { useReveal, useSimpleMotion } from './motion';
import './TrendAnalysis.css';
import WaterFlow from '../../../components/WaterFlow';
import { setSeaDepth } from '../../../components/seaDepth';

// What kind of video this is. Each choice searches YouTube Shorts for that kind (the searches live in the backend).
const TOPICS = [
  ['podcast / interview', 'Podcast / interview'], ['travel vlog', 'Travel vlog'], ['comedy / skit', 'Comedy / skit'],
  ['talking head / explainer', 'Talking head / explainer'], ['food / cooking', 'Food / cooking'],
  ['fitness / lifestyle', 'Fitness / lifestyle'], ['gaming', 'Gaming'], ['tech / product review', 'Tech / product review'],
];
const DEFAULT_GOAL = 'Help me improve this clip’s editing.';
const EDIT_COLOR = 'var(--ta-edit)';
const REF_COLORS = ['var(--ta-ref)', 'var(--ta-ref-2)', 'var(--ta-ref-3)', 'var(--ta-ref-4)'];

/** Server errors in plain words: never raw JSON, never a stack of field names. */
function friendly(e) {
  const m = String(e?.message || e || '').trim();
  if (/extra_forbidden|Extra inputs|Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Couldn’t reach Cascade just now. Please try again in a moment.';
  if (/^[[{]/.test(m)) return 'Something went wrong starting the analysis. Please try again.';
  return m || 'Something went wrong. Please try again.';
}
/** Why no trending video could be used, from the saved diagnostics. */
function whyNone(failures = []) {
  const codes = new Set(failures.map(f => f.code));
  if (codes.has('youtube_bot_challenge')) return 'YouTube asked this computer to prove it isn’t a bot, so videos couldn’t be downloaded.';
  if (codes.has('rate_limited') || codes.has('quota_or_credit_exhausted')) return 'YouTube or the AI service is limiting requests right now.';
  if (codes.has('no_recent_results')) return 'Nothing recent matched this topic.';
  if (codes.has('no_matching_results')) return 'None of the popular videos found were the same kind of video as yours.';
  if (codes.size) return 'The videos found couldn’t be downloaded or analyzed.';
  return '';
}

/** A section that fades up once when it scrolls into view. */
function Reveal({ scrollRef, as: Tag = 'section', className = '', children, ...rest }) {
  const [ref, shown] = useReveal(scrollRef);
  return <Tag ref={ref} className={`ta-reveal${shown ? ' is-in' : ''} ${className}`} {...rest}>
    {typeof children === 'function' ? children(shown) : children}
  </Tag>;
}

/** One big "You vs. Trending" scorecard: what we measured on your edit, what the trending videos do, and a plain verdict.
 *  tone: 'good' (on trend) or 'warn' (worth changing); value/trend are short strings (already measured). */
function Scorecard({ icon, label, value, trend, verdict, tone, note }) {
  return <article className={`ta-score ta-score-${tone || 'plain'}`}>
    <h3><Icon name={icon} /> {label}</h3>
    <div className="ta-score-row">
      <div><small><i className="ta-key ta-key-edit" /> You</small><p className="ta-score-big">{value ?? <span className="ta-na">Not measured</span>}</p></div>
      <span className="ta-score-vs" aria-hidden="true">vs</span>
      <div><small><i className="ta-key ta-key-ref" /> Trending</small><p className="ta-score-big ta-score-trend">{trend ?? <span className="ta-na">Not measured</span>}</p></div>
    </div>
    {verdict && <p className="ta-score-verdict">{tone === 'good' ? <Icon name="checkCircle" /> : <Icon name="alert" />} {verdict}</p>}
    {note && <p className="ta-score-note">{note}</p>}
  </article>;
}

const mean = values => { const v = (values || []).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

function rangeText(r, fmt = v => v.toFixed(1), unit = ' s') {
  if (!r) return null;
  return r.count === 1 || Math.abs(r.max - r.min) < 0.05 ? `${fmt(r.min)}${unit}` : `${fmt(r.min)}–${fmt(r.max)}${unit}`;
}

export default function TrendAnalysis({ projectId, clip, state, info, flush, change, onClose, onOpenEditor, clips = [], onSelectClip }) {
  const api = useApi();
  const simple = useSimpleMotion();
  const backdrop = useRef(null), sheet = useRef(null), scrollRef = useRef(null), workspace = useRef(null);
  const editVideo = useRef(null), refVideo = useRef(null);
  const [record, setRecord] = useState(null), [previous, setPrevious] = useState(null);
  const [error, setError] = useState(''), [starting, setStarting] = useState(false);
  const [topic, setTopic] = useState(''), [choice, setChoice] = useState(''), [links, setLinks] = useState([]), [linkDraft, setLinkDraft] = useState('');
  const [adding, setAdding] = useState(false), [linkError, setLinkError] = useState('');
  const [active, setActive] = useState(0);
  const [audio, setAudio] = useState('edit'); // whose sound is on
  const [accepted, setAccepted] = useState([]);
  const [startAt, setStartAt] = useState(null); // open the next reference at this second
  const [more, setMore] = useState(false); // "See the numbers" (charts, trending videos, side by side) is open
  const alive = useRef(true);

  // ---------- data (same endpoints the Trends popup used) ----------
  // While Trends is open, the page's sea behind it zooms in and sinks deeper (components/seaDepth.js)
  useEffect(() => { setSeaDepth(1); return () => setSeaDepth(0); }, []);

  useEffect(() => {
    alive.current = true; let cancelled = false;
    api.getTrends(projectId, clip.job_id, clip.clip_index)
      .then(data => { if (!cancelled) { setRecord(data); { const saved = data.topic_override || ''; const known = TOPICS.some(([key]) => key === saved.toLowerCase()); setChoice(known ? saved.toLowerCase() : saved ? 'other' : ''); setTopic(known ? '' : saved); } } })
      .catch(e => !cancelled && setError(friendly(e)));
    return () => { cancelled = true; alive.current = false; };
  }, [api, projectId, clip.job_id, clip.clip_index]);
  useEffect(() => {
    if (record?.status !== 'running') return undefined;
    const timer = setTimeout(() => api.getTrends(projectId, clip.job_id, clip.clip_index, record.id)
      .then(data => { if (alive.current) { setRecord(data); setError(''); } })
      .catch(e => { if (alive.current) { setError(friendly(e)); setRecord(r => ({ ...r, status: 'error' })); } }), 1600);
    return () => clearTimeout(timer);
  }, [api, projectId, clip.job_id, clip.clip_index, record]);

  async function analyze(force = false) {
    setStarting(true); setError(''); if (record?.result) setPrevious(record);
    try {
      await flush?.();
      const data = await api.analyzeTrends(projectId, clip.job_id, clip.clip_index, { state, goal: record?.goal || DEFAULT_GOAL, topic: choice === 'other' ? topic.trim() : choice, ...(links.length ? { references: links } : {}), force });
      if (alive.current) { setRecord(data); setActive(0); }
    } catch (e) { if (alive.current) setError(friendly(e)); }
    finally { if (alive.current) setStarting(false); }
  }

  // ---------- the window behaves like a dialog: Esc, click outside, focus, background inert ----------
  const review = usePreview({ projectId, clip, state, researchId: (record?.result ? record : previous)?.id });
  const closeRef = useRef(onClose); const reviewRef = useRef(review);
  useEffect(() => { closeRef.current = onClose; reviewRef.current = review; });
  useEffect(() => {
    document.querySelectorAll('video, audio').forEach(m => m.pause());
    const previousFocus = document.activeElement;
    const others = Array.from(document.body.children).filter(n => n !== backdrop.current && n instanceof HTMLElement);
    const inert = others.map(n => n.inert); others.forEach(n => { n.inert = true; });
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    sheet.current?.focus();
    const key = e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (reviewRef.current.preview) reviewRef.current.close(); else closeRef.current?.();
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      others.forEach((n, i) => { n.inert = inert[i]; });
      document.body.style.overflow = overflow; previousFocus?.focus?.();
    };
  }, []);

  // ---------- derived view ----------
  const running = starting || record?.status === 'running';
  const analysis = record?.result ? record : previous || record;
  const view = viewData(analysis, state, info);
  const { result, references, suggestions } = view;
  const finished = Boolean(analysis?.result);
  const changed = finished && !running && !same(analysis.edit_state, state);
  const problem = error || (record?.status === 'error' ? problemText(record.message) : '');
  const examples = references.filter(r => r.kind !== 'tutorial');
  const reference = examples[Math.min(active, examples.length - 1)];
  const multiple = examples.length >= 2;
  const modeLabel = multiple ? 'Trend Analysis' : 'Reference Comparison';
  const demo = /mock|fixture|offline/i.test(result.coverage || '');
  const time = useMemo(() => timelineClock(state), [state]);

  const editM = measuredVideo(result.edit_measured);
  const refMs = examples.map(r => measuredVideo(r.measured));
  const f = editFindings(state, info, editM);
  const cues = editCues(state, info);
  const music = musicSpans(state);
  const duration = editM?.duration ?? time.duration;
  const avgRange = range(refMs.map(m => m?.avgShot));
  const firstCut = refMs.map(m => (m?.cuts ? (m.cuts[0] ?? m.span) : null));
  const fastOpen = countWhere(firstCut, t => t <= 3);
  // For the scorecards and the graphs' one-line takeaways (all measured)
  const editFirstCut = editM?.cuts ? (editM.cuts[0] ?? editM.span) : null;
  const refAvgShot = mean(refMs.map(m => m?.avgShot));
  const paceSlow = editM?.avgShot != null && avgRange ? editM.avgShot > avgRange.max * 1.15 : null;
  const editLoud = mean(editM?.loudness);
  const refLoud = mean(refMs.map(m => mean(m?.loudness)));
  const loudGap = editLoud != null && refLoud != null ? refLoud - editLoud : null;
  const per5 = m => (m?.cuts && m.span ? (m.cuts.length / m.span) * 5 : null);
  const editPer5 = per5(editM), refPer5 = mean(refMs.map(per5));
  const paceLine = editPer5 != null && refPer5 != null
    ? `Trending videos cut about ${Math.round(refPer5 * 10) / 10} times every 5 seconds. Yours cuts about ${Math.round(editPer5 * 10) / 10}.${refAvgShot != null ? ` That's a new shot every ${secs(refAvgShot)} for them.` : ''}`
    : 'How often each video changes shot, every 5 seconds.';
  const loudLine = loudGap == null ? 'Your edit’s loudness over time, with the trending videos on top.'
    : loudGap > 3 ? `Trending videos stay about ${Math.round(loudGap)} dB louder the whole way through. Add music and sound effects to keep the energy up.`
    : 'Your edit is about as loud as the trending videos.';

  const toOutput = useCallback(at => (Number.isFinite(at) && kept(at, state) ? time.output(at) : null), [state, time]);
  const ideas = suggestions.map(s => {
    const out = toOutput(s.at);
    const when = ['captions', 'pause_removal'].includes(s.technique) || out == null ? null : s.technique === 'hook' ? [0, out] : [out, null];
    const cited = s.source_ids.length;
    const fallback = cited ? `Seen in ${cited} of ${references.length} reference${references.length === 1 ? '' : 's'}.` : 'AI suggestion based on your edit; no reference showed this directly.';
    const observed = {
      hook: f.firstWords != null ? `Your first spoken words start at ${secs(f.firstWords)}.${fastOpen.of ? ` ${fastOpen.hits} of ${fastOpen.of} reference${fastOpen.of === 1 ? '' : 's'} change shot within the first 3 s.` : ''}` : null,
      pause_removal: editM?.avgShot != null && avgRange ? `Your shots average ${secs(editM.avgShot)}; references average ${rangeText(avgRange)}.` : null,
      captions: f.captionCoverage != null ? (f.captionsOn ? `Captions are on screen for ${Math.round(f.captionCoverage * 100)}% of your edit.` : 'Captions are turned off in your edit.') : null,
      music: f.conflicts.length ? `Music may cover speech at ${f.conflicts.map(c => `${clock(c.start)}–${clock(c.end)}`).slice(0, 2).join(', ')}.` : f.hasMusic ? `Music plays at ${Math.round(f.musicLevel * 100)}% under speech.` : 'Your edit has no music track.',
      punch_in: editM?.cuts && avgRange ? `${editM.cuts.length} shot changes in your edit; references average a new shot every ${rangeText(avgRange)}.` : null,
      broll: editM?.cuts && avgRange ? `${editM.cuts.length} shot changes in your edit; references average a new shot every ${rangeText(avgRange)}.` : null,
    }[s.technique] || fallback;
    return { ...s, range: when, observed };
  });
  const strengths = view.strengths.map(text => ({ text }));

  // ---------- playback ----------
  const playing = useCallback(who => {
    setAudio(who);
    if (who === 'edit') refVideo.current?.pause(); else editVideo.current?.pause();
  }, []);
  // Playing a moment opens "See the numbers" (where the videos are) and scrolls down to them
  function toWorkspace(then) {
    setMore(true);
    requestAnimationFrame(() => { workspace.current?.scrollIntoView({ behavior: simple ? 'auto' : 'smooth', block: 'start' }); then?.(); });
  }
  function seekEdit(t) {
    setAudio('edit'); refVideo.current?.pause();
    toWorkspace(() => editVideo.current?.seek(t, true));
  }
  function seekRef(t) {
    setAudio('reference'); editVideo.current?.pause();
    toWorkspace(() => refVideo.current?.seek(t, true));
  }
  function compareOpenings() { editVideo.current?.restart(); refVideo.current?.restart(); }
  function openEditor(t) {
    if (Number.isFinite(t)) onOpenEditor?.(time.source(t)); else onOpenEditor?.();
  }
  function accept(p) {
    change?.(p.candidate);
    setAccepted(a => [...a, p.index]);
    review.close();
  }

  // ---------- add reference ----------
  function addLink(e) {
    e.preventDefault();
    const value = linkDraft.trim();
    if (!/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|live\/))[\w-]{11}/.test(value)) { setLinkError('Paste a YouTube video or Shorts link.'); return; }
    if (links.length >= 3) { setLinkError('You can add up to 3 references.'); return; }
    setLinks(l => (l.includes(value) ? l : [...l, value])); setLinkDraft(''); setLinkError(''); setAdding(false);
  }

  const timelineRows = [
    { id: 'edit', label: 'Your edit', color: EDIT_COLOR, cuts: editM?.cuts ?? null, span: editM?.span ?? duration, onSeek: seekEdit },
    ...examples.map((r, i) => ({ id: r.id, label: `Ref ${i + 1}`, color: REF_COLORS[i % 4], cuts: refMs[i]?.cuts ?? null, span: refMs[i]?.span ?? 0,
      onSeek: i === active ? seekRef : t => { setAudio('reference'); editVideo.current?.pause(); setActive(i); setStartAt(t); workspace.current?.scrollIntoView({ behavior: simple ? 'auto' : 'smooth', block: 'start' }); } })),
  ];

  const status = <div className="ta-status">
    {running && <div className="ta-progress" role="status"><span className="ta-spinner" aria-hidden="true" /><div><strong>{starting ? 'Getting your clip ready…' : record?.message || 'Analyzing…'}</strong><small>This takes a few minutes. You can go back to editing and return.</small></div></div>}
    {problem && !running && <div className="ta-problem" role="alert"><p>{problem}</p><button type="button" className="btn btn-small" onClick={() => analyze(true)} disabled={!state}>Try again</button></div>}
    {changed && <p className="ta-note" role="status"><Icon name="alert" /> You’ve edited this clip since this analysis. Measurements describe the analyzed version; analyze again to include your changes.</p>}
    {demo && <p className="ta-note ta-note-demo"><Icon name="alert" /> Demonstration data — this report uses test fixtures, not live YouTube analysis.</p>}
  </div>;

  const body = !record && !error ? <div className="ta-loading" role="status" aria-label="Loading analysis">
    <div className="ta-skeleton" style={{ height: 320 }} /><div className="ta-skeleton" style={{ height: 120 }} /></div>
    : !finished ? <section className="ta-empty">
      <Icon name="sparkles" size={34} />
      <h2>{running ? 'Your comparison is on its way' : 'No comparison yet'}</h2>
      <p>{running ? 'We’re finding relevant videos on YouTube and measuring their cuts and audio next to yours.' : 'Analyze this clip to compare it with recent YouTube videos on the same topic. Analyzing never changes your edit.'}</p>
      {!running && <button type="button" className="btn btn-small btn-primary" onClick={() => analyze()} disabled={!state}><Icon name="sparkles" /> Analyze clip</button>}
    </section>
    : <>
      {/* Two short sections: what to change in the editing, and in the sound (TrendSections.jsx) */}
      <Guide tone="done" className="ta-intro">{examples.length
        ? `I compared your edit with ${examples.length} trending video${examples.length === 1 ? '' : 's'} like it. Here’s what to try, in two parts: the editing and the sound.`
        : 'No trending videos could be measured this time, so these are my own ideas for your edit.'}</Guide>
      <TrendSections suggestions={ideas} onSeek={seekEdit} onOpenEditor={openEditor} canPreview={Boolean(change)} accepted={accepted}
        previewing={review.previewing} onPreview={review.open}
        m={{
          youShot: editM?.avgShot != null ? secs(editM.avgShot) : null, trendShot: avgRange ? rangeText(avgRange) : null, paceSlow,
          firstCut: editFirstCut, firstCutText: editFirstCut != null ? secs(editFirstCut) : null,
          fastOpen: fastOpen.of ? `${fastOpen.hits} of ${fastOpen.of} cut in 3 s` : null,
          loud: editLoud, refLoud, loudGap, hasMusic: f.hasMusic, conflicts: f.conflicts.length,
          sfx: (state?.audio || []).filter(item => item.track === 'sfx').length,
        }} />
      <ChangePreview preview={review.preview} projectId={projectId} clip={clip} info={info} state={state} onAccept={accept} onClose={review.close} />

      {/* Everything else, closed until you ask for it: the summary, scorecards, charts, the trending videos and side by side */}
      <details className="ta-more" open={more} onToggle={e => setMore(e.currentTarget.open)}>
        <summary><Icon name="chevronDown" /> See the numbers and the trending videos</summary>
      <Reveal scrollRef={scrollRef} className="ta-section ta-verdict" aria-labelledby="ta-verdict-title">
        <h2 id="ta-verdict-title" className="ta-big-title">How your edit compares</h2>
        <Guide tone="done">{view.summary}</Guide>
        <div className="ta-scores">
          <Scorecard icon="scissors" label="A new shot every" value={editM?.avgShot != null ? secs(editM.avgShot) : null}
            trend={avgRange ? rangeText(avgRange) : null}
            tone={paceSlow == null ? null : paceSlow ? 'warn' : 'good'}
            verdict={paceSlow == null ? null : paceSlow ? 'Slower than trending' : 'On trend'}
            note={editM?.cuts ? `${editM.cuts.length} cuts in your ${secs(editM.span, 0)} edit.` : null} />
          <Scorecard icon="star" label="First cut" value={editFirstCut != null ? secs(editFirstCut) : null}
            trend={fastOpen.of ? `${fastOpen.hits} of ${fastOpen.of}` : null}
            tone={editFirstCut == null ? null : editFirstCut <= 3 ? 'good' : 'warn'}
            verdict={editFirstCut == null ? null : editFirstCut <= 3 ? 'Opens fast, like trending' : 'Opens slower than trending'}
            note={fastOpen.of ? `${fastOpen.hits} of ${fastOpen.of} trending videos change shot in the first 3 seconds.` : "Trending videos grab you in the first 3 seconds."} />
          <Scorecard icon="volume" label="How loud it is" value={editLoud != null ? `${Math.round(editLoud)} dB` : null}
            trend={refLoud != null ? `${Math.round(refLoud)} dB` : null}
            tone={loudGap == null ? null : loudGap > 3 ? 'warn' : 'good'}
            verdict={loudGap == null ? null : loudGap > 3 ? 'Quieter than trending' : 'As loud as trending'}
            note={f.hasMusic ? 'Your edit has music.' : 'Your edit has no music track yet.'} />
        </div>
        {strengths.length > 0 && <div className="ta-keep"><h3><Icon name="checkCircle" /> Keep doing</h3>
          <ul>{strengths.map(item => <li key={item.text}>{item.text}</li>)}</ul></div>}
      </Reveal>

      {/* 3. The graphs, each with its takeaway in one sentence */}
      <Reveal scrollRef={scrollRef} className="ta-section" aria-labelledby="ta-graphs-title">
        {shown => <>
          <header className="ta-section-head"><div><h2 id="ta-graphs-title" className="ta-big-title">See the difference</h2></div>
            <div className="ta-legend" aria-label="Colors">{timelineRows.map(r => <span key={r.id}><i style={{ background: r.color }} />{r.label}</span>)}</div></header>
          <article className="ta-panel ta-graph">
            <h3>How fast they cut</h3>
            <p className="ta-takeaway">{paceLine}</p>
            <PacingChart shown={shown} height={300} series={timelineRows.map(r => ({ id: r.id, label: r.label, color: r.color, cuts: r.cuts, span: r.span }))} />
            <p className="ta-muted">Cuts in every 5 seconds. Higher means faster cutting.</p>
          </article>
          <div className="ta-graph-pair">
            <article className="ta-panel ta-graph">
              <h3>Where each video cuts</h3>
              <p className="ta-takeaway">Every line is a cut. More lines, packed closer, means a faster edit. Click one to jump there.</p>
              <ShotTimeline rows={timelineRows} shown={shown} />
            </article>
            <article className="ta-panel ta-graph">
              <h3>How loud the sound is</h3>
              <p className="ta-takeaway">{loudLine}</p>
              <AudioChart shown={shown} height={260} duration={Math.max(1, duration)} loudness={editM?.loudness} window={editM?.window} cues={cues} music={music} conflicts={f.conflicts} onSeek={seekEdit}
                references={examples.map((r, i) => ({ id: r.id, color: REF_COLORS[i % 4], loudness: refMs[i]?.loudness, window: refMs[i]?.window || .5 }))} />
              <p className="ta-muted">Green: your edit. Thin lines: the trending videos.</p>
            </article>
          </div>
        </>}
      </Reveal>

      {/* 4. The trending videos, and your edit next to them */}
      <Reveal scrollRef={scrollRef} className="ta-section" aria-labelledby="ta-trend-title">
        <header className="ta-section-head"><div><h2 id="ta-trend-title" className="ta-big-title">The trending videos</h2></div>
          <p className="ta-muted ta-head-note">{examples.length ? `Popular ${result.video_kind || ''} Shorts from the past year, like yours. Tap one to watch it next to your edit.` : ''}</p></header>
        {examples.length > 0 ? <Viral references={examples} active={Math.min(active, examples.length - 1)} colors={REF_COLORS} onPick={i => { setStartAt(null); setActive(i); workspace.current?.scrollIntoView({ behavior: simple ? 'auto' : 'smooth', block: 'start' }); }} />
          : <p className="ta-unavailable">{whyNone(result.failures) || 'No popular videos like yours were found.'} Type what kind of video it is, add a reference link above, or press Analyze again in a few minutes.</p>}
      </Reveal>

      <Reveal scrollRef={scrollRef} className="ta-section ta-workspace" aria-labelledby="ta-compare-title">
        <header className="ta-section-head" ref={workspace}>
          <div><h2 id="ta-compare-title" className="ta-big-title">Side by side</h2></div>
          <div className="ta-head-actions">
            <button type="button" className="btn btn-small" onClick={compareOpenings} disabled={!reference}><Icon name="repeat" /> Play both openings</button>
            <span className="ta-audio-pill" role="status"><Icon name="volume" /> Sound: {audio === 'edit' ? 'Your edit' : 'Trending video'}</span>
          </div>
        </header>
        <div className="ta-compare">
          <article className="ta-panel">
            <header><span className="ta-tag ta-tag-edit">Your edit</span><h3>{clip.title || 'Untitled clip'}</h3>
              <p className="ta-muted">{clock(duration)}</p></header>
            <EditVideo ref={editVideo} projectId={projectId} clip={clip} state={state} info={info} audible={audio === 'edit'} onPlay={playing} />
            <button type="button" className="ta-sound" aria-pressed={audio === 'edit'} onClick={() => playing('edit')}><Icon name={audio === 'edit' ? 'volume' : 'mute'} /> {audio === 'edit' ? 'Sound on' : 'Hear this one'}</button>
          </article>
          <article className="ta-panel">
            {reference ? <>
              <header><span className="ta-tag ta-tag-ref">Trending{examples.length > 1 ? ` ${Math.min(active, examples.length - 1) + 1} of ${examples.length}` : ''}</span>
                <h3>{reference.title || 'Untitled video'}</h3>
                <p className="ta-muted">{reference.measured?.duration ? clock(reference.measured.duration) : 'Length not measured'} · {reference.user_added ? 'Added by you' : 'YouTube'}</p></header>
              {examples.length > 1 && <div className="ta-ref-tabs" role="tablist" aria-label="Trending videos">{examples.map((r, i) =>
                <button key={r.id} type="button" role="tab" aria-selected={i === active} className={i === active ? 'is-active' : ''} onClick={() => { setStartAt(null); setActive(i); }} style={{ '--series': REF_COLORS[i % 4] }}>Ref {i + 1}</button>)}</div>}
              <ReferenceVideo key={reference.id} ref={refVideo} reference={reference} start={startAt} audible={audio === 'reference'} onPlay={playing} />
              <button type="button" className="ta-sound" aria-pressed={audio === 'reference'} onClick={() => playing('reference')}><Icon name={audio === 'reference' ? 'volume' : 'mute'} /> {audio === 'reference' ? 'Sound on' : 'Hear this one'}</button>
            </> : <div className="ta-unavailable ta-panel-empty"><Icon name="youtube" size={28} /><p>No trending videos could be analyzed in this run. Try again, pick another type of video, or add a reference link.</p></div>}
          </article>
        </div>
      </Reveal>

      </details>

      <footer className="ta-footnote">
        <p>{result.coverage || 'YouTube references only.'} This is guidance, not a prediction of how your clip will perform.</p>
        {view.evidenceWarning && <p>{view.evidenceWarning}</p>}
      </footer>
    </>;

  return createPortal(<div className="ta-backdrop" ref={backdrop} onMouseDown={e => { if (e.target === e.currentTarget && !review.preview) onClose?.(); }}>
   <div className="ta-sheet" ref={sheet} role="dialog" aria-modal="true" aria-labelledby="ta-title" tabIndex={-1}>
    <div className="ta-topbar">
      <span className="ta-mode"><Icon name="sparkles" /> {finished ? modeLabel : 'Trend Analysis'}</span>
      <button type="button" className="btn btn-small" onClick={onClose} aria-label="Close trend analysis"><Icon name="close" /> Close</button>
    </div>
    <div className="ta-scroll" ref={scrollRef}>
      <header className="ta-hero ta-hero-compact">
        <WaterFlow within deep />
        <div className="ta-hero-copy">
          <h1 id="ta-title">Your edit vs. <span>what’s trending</span></h1>
        <form className="ta-controls" onSubmit={e => { e.preventDefault(); analyze(); }}>
          <label className="ta-field"><span>Edited video</span>
            <select value={`${clip.job_id}:${clip.clip_index}`} onChange={e => onSelectClip?.(clips.find(x => `${x.job_id}:${x.clip_index}` === e.target.value))} disabled={!onSelectClip || clips.length < 2}>
              {(clips.length ? clips : [clip]).map((x, i) => <option key={`${x.job_id}:${x.clip_index}`} value={`${x.job_id}:${x.clip_index}`}>{i + 1}. {x.title || 'Clip'}</option>)}
            </select></label>
          <label className="ta-field ta-field-grow"><span>Type of video</span>
            <select value={choice} onChange={e => setChoice(e.target.value)}>
              <option value="">Detect from my clip</option>
              {TOPICS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              <option value="other">Other…</option>
            </select></label>
          {choice === 'other' && <label className="ta-field ta-field-grow"><span>What to search for</span>
            <input value={topic} onChange={e => setTopic(e.target.value)} maxLength={160} placeholder="e.g. street food tour, wedding speech" /></label>}
          <div className="ta-control-actions">
            <button type="button" className="btn btn-small" onClick={() => setAdding(a => !a)} aria-expanded={adding}><Icon name="plus" /> Add Reference</button>
            <button type="submit" className="btn btn-small btn-primary" disabled={running || !state}><Icon name="sparkles" /> {running ? 'Analyzing…' : finished ? 'Analyze again' : 'Analyze'}</button>
          </div>
        </form>
        {adding && <form className="ta-add" onSubmit={addLink}>
          <label htmlFor="ta-link">Paste a YouTube link</label>
          <div><input id="ta-link" value={linkDraft} onChange={e => setLinkDraft(e.target.value)} placeholder="https://youtube.com/shorts/…" autoFocus />
            <button type="submit" className="btn btn-small">Add</button></div>
          {linkError && <small role="alert" className="ta-error">{linkError}</small>}
          <small className="ta-muted"><Icon name="alert" /> Uploading a reference file isn’t available yet — links only.</small>
        </form>}
        {links.length > 0 && <ul className="ta-chips" aria-label="References you added">{links.map(l => <li key={l}>{l.replace(/^https?:\/\/(www\.)?/, '').slice(0, 38)}
          <button type="button" aria-label={`Remove ${l}`} onClick={() => setLinks(x => x.filter(y => y !== l))}><Icon name="close" /></button></li>)}
          <li className="ta-muted">Used on the next Analyze</li></ul>}
        </div>
        <Guide big live tone={problem && !running ? 'warn' : 'info'}>
          {running ? <>I’m on it. {record?.message || 'Starting…'}</>
            : problem ? <>That didn’t work, but your clip is safe. {problem}</>
            : finished ? <>All done! I found {examples.length ? `${examples.length} popular video${examples.length === 1 ? '' : 's'} like yours` : 'no popular videos like yours this time'} and compared them with your edit. Scroll down, I’ll walk you through it.</>
            : <>Hi, I’m your Cascade guide! Pick the type of video and press Analyze. I’ll find popular videos like yours, compare them with your edit, and show you how to improve it.</>}
        </Guide>
      </header>
      <main className="ta-main">{status}{body}</main>
    </div>
   </div>
  </div>, document.body);
}
