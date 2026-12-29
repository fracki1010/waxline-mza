import { useEffect, useRef } from "react";

// Moves focus to the screen heading when the screen appears, so keyboard and screen-reader
// users are not left on <body> after a transition. `enabled: false` skips it (fast cold start).
export function useScreenFocus(enabled = true) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!enabled) return;
    // From the top: otherwise the last screen's scroll leaves the heading under the fixed bar.
    document.documentElement.scrollTop = 0;
    ref.current?.focus({ preventScroll: true });
  }, [enabled]);
  return ref;
}
