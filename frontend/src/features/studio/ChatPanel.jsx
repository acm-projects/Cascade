import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./ChatPanel.css";
import leafCream from "../../assets/icons/leaf-cream.svg";
import Mascot from "../../components/Mascot";
import { requestedClipCount, requestedClipLength } from './clipCount';

const DEFAULT_CLIPS = 4;   // when the prompt doesn't say how many

// The AI Studio chat column: messages on top (they scroll), prompt box pinned at the bottom.
//   messages         - [{ id?, role: "user" | "assistant", text }]
//   onSend(text, n, seconds) - called with the prompt, how many clips to find (1-50) and how long each should be
//                      (5 = short moments, 15, 30 or 60; read from the prompt like the count). If it returns
//                      (or resolves to) false, the prompt stays in the box so it isn't lost.
//   disabled         - true while waiting for an answer
//   text, onTextChange - optional: let the page fill the box (e.g. "Reuse prompt")
//   note             - optional line under the box (e.g. "2 picked clips will guide this prompt")
//   chips            - picked-clip controls above the composer
function ChatPanel({ messages, onSend, disabled = false, text: controlledText, onTextChange, note, chips,
  focusRequest, onStop, onRetry, onRetryBackup, onReuse, prefill }) {
  const [ownText, setOwnText] = useState("");
  const text = controlledText ?? ownText;
  const setText = onTextChange ?? setOwnText;
  const [countError, setCountError] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);
  // The prompt box is a pill with the send button inside it. One line: the text and the button side by side.
  // Longer: the box grows (up to a limit, then scrolls) and the button drops to its own row at the bottom right.
  const [multiline, setMultiline] = useState(false);
  const wrapLength = useRef(0);   // how long the text was when it went multi-line (so it doesn't flip back and forth)
  useLayoutEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    const style = getComputedStyle(box);
    const oneLine = parseFloat(style.lineHeight) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const overflows = box.scrollHeight > oneLine + 2;
    if (!multiline && text && (overflows || text.includes("\n"))) {
      wrapLength.current = text.length;
      setMultiline(true);
    } else if (multiline && (!text || (!text.includes("\n") && text.length < wrapLength.current))) {
      setMultiline(false);
    }
    box.style.height = `${Math.min(box.scrollHeight, 168)}px`;
  }, [text, multiline]);
  const promptRefs = useRef(new Map());
  const lastMessageId = messages.at(-1)?.id;

  // Keep the newest message in view
  useEffect(() => {
    if (!focusRequest) listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [lastMessageId, focusRequest]);

  useEffect(() => {
    const target = promptRefs.current.get(focusRequest?.jobId);
    const list = listRef.current;
    if (!target || !list) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ top: list.scrollTop + target.getBoundingClientRect().top
      - list.getBoundingClientRect().top - 12, behavior: reduced ? 'instant' : 'smooth' });
    target.focus({ preventScroll: true });
  }, [focusRequest]);

  async function send() {
    const prompt = text.trim();
    if (!prompt || disabled) return;
    let count;
    try { count = requestedClipCount(prompt, DEFAULT_CLIPS); }   // "Find 10 funny clips" asks for 10
    catch (error) { setCountError(error.message); return; }
    setCountError('');
    const sent = await onSend(prompt, count, requestedClipLength(prompt));   // "short clips", "5 second clips" -> 5
    if (sent !== false) setText("");
  }

  function handleKeyDown(event) {
    // Enter sends; Shift+Enter makes a new line. isComposing: don't send a half-typed
    // Japanese/Chinese/Korean word whose Enter is choosing characters.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  return (
    <section className="chat-panel wood-panel" aria-label="AI assistant chat">
      <header className="chat-panel-header">
        <span className="chat-panel-figure"><Mascot variant="full" size={124} director="detective" /></span>
        <div>
          <h2>Cassie</h2>
          <p>Tell me what clips to find.</p>
        </div>
      </header>

      <div className="chat-panel-messages" ref={listRef} aria-live="polite">
        {messages.length === 0 && (
          <p className="chat-panel-hint">Try: "Find the funniest moments" or "Clips about the new product".</p>
        )}
        {messages.map((message, i) => (
          <div key={message.id ?? i}
            ref={element => {
              if (message.role !== 'user' || !message.jobId) return;
              if (element) promptRefs.current.set(message.jobId, element);
              else promptRefs.current.delete(message.jobId);
            }}
            tabIndex={message.role === 'user' && message.jobId ? -1 : undefined}
            className={`chat-bubble chat-bubble-${message.role}${message.role === 'user' && message.jobId && focusRequest?.jobId === message.jobId ? ' chat-bubble-focused' : ''}`}>
            {message.text}
            {message.group?.parent_clips?.length > 1 && <div className="chat-reference-context">
              <b>Combined references</b>
              {message.group.parent_clips.map((reference, index) => <span key={index}>
                {index + 1}. {reference.title || 'Selected clip'}
              </span>)}
            </div>}
            {message.group && <div className="chat-generation-actions">
              {['queued', 'processing'].includes(message.group.state) &&
                <button type="button" className="btn btn-small" onClick={() => onStop?.(message.group.job_id)}>Stop</button>}
              {message.group.state === 'error' &&
                <button type="button" className="btn btn-small" onClick={() => onRetry?.(message.group.job_id)}>Retry</button>}
              {message.group.backup_state === 'failed' &&
                <button type="button" className="btn btn-small" onClick={() => onRetryBackup?.(message.group.job_id)}>Retry cloud backup</button>}
              <button type="button" className="btn btn-small" onClick={() => onReuse?.(message.group.prompt)}>Reuse prompt</button>
            </div>}
          </div>
        ))}
      </div>

      <form className="chat-panel-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {chips}
        <div className={`chat-panel-row${multiline ? " is-multiline" : ""}`}>
          <textarea
            ref={inputRef}
            className="chat-panel-input"
            rows={1}
            placeholder="e.g. Find 10 funny clips…"
            aria-label="Prompt"
            value={text}
            onFocus={() => { if (prefill && !text.trim() && !disabled) setText(prefill); }}   // the demo's prompt
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          {/* Just the leaf, in a round button inside the box */}
          <button type="submit" className="chat-panel-send" aria-label="Send" title="Send" disabled={disabled || !text.trim()}>
            <img src={leafCream} alt="" />
          </button>
        </div>
        {note && <p className="chat-panel-note">{note}</p>}
        {countError && <p role="alert">{countError}</p>}
      </form>
    </section>
  );
}

export default ChatPanel;
