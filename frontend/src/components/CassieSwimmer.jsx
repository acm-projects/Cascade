import { useEffect, useRef, useState } from "react";

// Cassie swimming in her diving gear, in 3D (features/landing3d/swimmerScene.js). Until the 3D is ready, or if the
// device can't draw it, the flat picture shows instead.
//   className - sizes the box she swims in
function CassieSwimmer({ className = "" }) {
  const holderRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const holder = holderRef.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = document.createElement("canvas");
    canvas.className = "cassie-swimmer-canvas";
    holder.prepend(canvas);
    let scene = null;
    let gone = false;
    import("../features/landing3d/swimmerScene")
      .then(({ createSwimmerScene }) => createSwimmerScene(canvas, { still }))
      .then((made) => {
        if (gone) made.stop();
        else { scene = made; setReady(true); }
      })
      .catch(() => {});   // no 3D: the picture stays
    return () => {
      gone = true;
      scene?.stop();
      canvas.remove();
    };
  }, []);

  return (
    <div ref={holderRef} className={`cassie-swimmer${ready ? " is-ready" : ""} ${className}`}>
      <img src="/images/cassie-diving.png" alt="Cassie swimming in her diving goggles, snorkel and yellow fins"
        className="cassie-swimmer-fallback" decoding="async" />
    </div>
  );
}

export default CassieSwimmer;
