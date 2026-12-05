"use client";
/* /motion demo only: replays the primitives inside the closest [data-replay-scope]. */
import {replayMotion} from "./MotionObserver";

export function Replay({label = "Replay"}: {label?: string}) {
  return (
    <button
      type="button"
      className="button secondary m-press m-ink"
      onClick={e => {
        const scope = e.currentTarget.closest("[data-replay-scope]");
        if (!scope) return;
        if (scope.hasAttribute("data-m-intro")) {
          scope.removeAttribute("data-m-intro");
          void (scope as HTMLElement).offsetWidth;
          scope.setAttribute("data-m-intro", "play");
          return;
        }
        scope.querySelectorAll("[data-motion]").forEach(el => replayMotion(el));
      }}
    >
      {label}
      <span aria-hidden="true">↻</span>
    </button>
  );
}
