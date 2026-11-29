import Mascot from '../../../components/Mascot';
import Cassie from '../../../components/Cassie';

// Cascade's frog walks the user through the analysis: a mascot with a speech bubble.
//   big  - the full, idling frog (top of the window); otherwise her round profile picture, like in the AI Editor chat
//   className - extra classes (e.g. spacing)
export default function Guide({ children, big = false, tone = 'info', live = false, className = '' }) {
  return <div className={`ta-guide${big ? ' ta-guide-big' : ''} ta-guide-${tone} ${className}`}>
    <span className="ta-guide-mascot">{big ? <Mascot variant="full" size={170} /> : <span className="ta-guide-avatar"><Cassie variant="head" size={44} /></span>}</span>
    <p className="ta-bubble" role={live ? 'status' : undefined}>{children}</p>
  </div>;
}

/** A numbered step heading with the guide's one-line introduction. */
export function Step({ number, title, children, id }) {
  return <header className="ta-step-head">
    <span className="ta-step-no" aria-hidden="true">{number}</span>
    <div><small className="ta-eyebrow">Step {number}</small><h2 id={id}>{title}</h2></div>
    {children && <Guide>{children}</Guide>}
  </header>;
}
