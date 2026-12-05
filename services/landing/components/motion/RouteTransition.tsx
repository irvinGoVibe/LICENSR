/*
 * M6 route transition. Wrap the routed content once in app/layout.tsx:
 *   <main id="main"><RouteTransition>{children}</RouteTransition></main>
 * Next 16.5 + React 19.3: <ViewTransition> needs no next.config flag.
 * Every App Router navigation runs in a React transition, so the content inside this boundary
 * "updates" and gets the .m-route class: 160ms fade out, 240ms fade in after 60ms (300ms total).
 * The header is pinned by view-transition-name: site-header (motion.css). Browser back/forward
 * skip the animation (React skips popstate transitions), which is the intended behaviour.
 */
import {ViewTransition, type ReactNode} from "react";

export function RouteTransition({children}: {children: ReactNode}) {
  return (
    <ViewTransition default="none" update="m-route">
      <div className="m-route">{children}</div>
    </ViewTransition>
  );
}
