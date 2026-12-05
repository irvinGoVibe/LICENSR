"use client";
/*
 * The one client component behind the motion system. It binds every [data-motion] element
 * (line, stamp, assessment-log) as it appears in the DOM, plays it once when it is in view
 * and leaves it in data-motion-state="done", which equals the static final state.
 * No animation library: CSS keyframes in styles/motion.css do the work.
 */
import {useEffect} from "react";

type State = "play" | "done";

const REDUCED = "(prefers-reduced-motion: reduce)";
const LOG_MAX_MS = 4500; // whole log under 5s
const LOG_STEP_MS = 320;

const bound = new WeakSet<Element>();
// "once per page" bookkeeping, keyed by pathname
const stamped = new Set<string>();
const logged = new Set<string>();

function setState(el: Element, s: State) {
  el.setAttribute("data-motion-state", s);
}

function isReduced() {
  return typeof window.matchMedia === "function" && window.matchMedia(REDUCED).matches;
}

function kinds(el: Element) {
  return (el.getAttribute("data-motion") || "").split(/\s+/);
}

/** Visible enough: 40% of the target, or 40% of the viewport when the target is taller. */
function inView(e: IntersectionObserverEntry, ratio: number) {
  if (!e.isIntersecting) return false;
  const vh = e.rootBounds?.height || window.innerHeight;
  return e.intersectionRatio >= ratio || e.intersectionRect.height >= vh * ratio;
}

function observeOnce(target: Element, ratio: number, run: () => void) {
  const io = new IntersectionObserver(
    entries => {
      for (const e of entries) {
        if (inView(e, ratio)) {
          io.disconnect();
          run();
          return;
        }
      }
    },
    {threshold: [0, 0.1, 0.2, 0.4, 0.6, 0.8, 1]},
  );
  io.observe(target);
}

function finishLog(log: Element) {
  if (log.getAttribute("data-motion-state") !== "done") setState(log, "done");
}

function bindLines(lines: Element[]) {
  // Lines in one group (data-motion-group, else the nearest section) draw as one route:
  // the 600ms budget is split across segments in DOM order.
  const groups = new Map<Element, Element[]>();
  for (const el of lines) {
    const root = el.closest("[data-motion-group]") || el.closest("section") || el;
    const list = groups.get(root) || [];
    list.push(el);
    groups.set(root, list);
  }
  for (const [root, list] of groups) {
    const total = Number(root.getAttribute("data-motion-group-dur")) || 600;
    const seg = total / list.length;
    list.forEach((el, i) => {
      const h = el as HTMLElement | SVGElement;
      h.style.setProperty("--m-line-dur", `${seg}ms`);
      h.style.setProperty("--m-line-delay", `${seg * i}ms`);
    });
    observeOnce(root, 0.4, () => list.forEach(el => setState(el, "play")));
  }
}

function bindStamp(el: Element) {
  const path = location.pathname;
  const repeat = el.hasAttribute("data-motion-repeat");
  if (!repeat && stamped.has(path)) return setState(el, "done");
  if (!repeat) stamped.add(path);
  // The stamp cell is small: wait until it is (almost) fully in view. 0.9, not 1: the hidden
  // state is scaled 1.04 inside an overflow:hidden plate, so the ratio can stop just under 1.
  observeOnce(el, 0.9, () => setState(el, "play"));
}

function bindLog(el: Element) {
  const path = location.pathname;
  const repeat = el.hasAttribute("data-motion-repeat");
  if (!repeat && logged.has(path)) return setState(el, "done");
  const n = Math.max(1, el.children.length);
  const custom = Number(el.getAttribute("data-motion-step"));
  const step = Math.min(custom > 0 ? custom : LOG_STEP_MS, LOG_MAX_MS / n);
  (el as HTMLElement).style.setProperty("--m-log-step", `${Math.round(step)}ms`);
  observeOnce(el, 0.4, () => {
    if (!repeat && logged.has(path)) return finishLog(el);
    if (!repeat) logged.add(path);
    setState(el, "play");
    window.setTimeout(() => finishLog(el), Math.round(step * n) + 40);
  });
}

function scan(root: ParentNode) {
  const found = Array.from(root.querySelectorAll("[data-motion]")).filter(el => !bound.has(el));
  if (!found.length) return;
  found.forEach(el => bound.add(el));
  const reduced = isReduced() || typeof IntersectionObserver === "undefined";
  const lines: Element[] = [];
  for (const el of found) {
    const k = kinds(el);
    const motionKind = k.includes("line") || k.includes("stamp") || k.includes("assessment-log");
    if (!motionKind) continue;
    if (reduced) {
      setState(el, "done");
      continue;
    }
    if (k.includes("line")) lines.push(el);
    else if (k.includes("stamp")) bindStamp(el);
    else if (k.includes("assessment-log")) bindLog(el);
  }
  if (lines.length) bindLines(lines);
}

/** Restart one primitive (used by the /motion demo). */
export function replayMotion(container: Element) {
  const targets = container.matches("[data-motion]")
    ? [container]
    : Array.from(container.querySelectorAll("[data-motion]"));
  for (const el of targets) {
    el.removeAttribute("data-motion-state");
    // force style recalc so the keyframes restart
    void (el as HTMLElement).getBoundingClientRect();
  }
  requestAnimationFrame(() => {
    for (const el of targets) {
      if (isReduced()) {
        setState(el, "done");
        continue;
      }
      setState(el, "play");
      if (kinds(el).includes("assessment-log")) {
        const step = parseFloat((el as HTMLElement).style.getPropertyValue("--m-log-step")) || LOG_STEP_MS;
        window.setTimeout(() => finishLog(el), Math.round(step * el.children.length) + 40);
      }
    }
  });
}

export function MotionObserver() {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("m-ready");
    scan(document);

    // New routes, streamed content and tab panels: bind whatever appears.
    let queued = 0;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        scan(document);
      });
    });
    mo.observe(document.body, {childList: true, subtree: true});

    // Animation end: drop to the static final state (clip-path and transform cleared).
    const onEnd = (e: AnimationEvent) => {
      const t = e.target as Element | null;
      if (!t || !(e.animationName === "m-line" || e.animationName === "m-stamp")) return;
      if (t.getAttribute("data-motion-state") === "play") setState(t, "done");
    };
    // M5: click on a playing log, or any key press while one plays, shows the final state.
    const onClick = (e: MouseEvent) => {
      const log = (e.target as Element | null)?.closest?.('[data-motion~="assessment-log"][data-motion-state="play"]');
      if (log) finishLog(log);
    };
    const onKey = () => {
      document.querySelectorAll('[data-motion~="assessment-log"][data-motion-state="play"]').forEach(finishLog);
    };
    // Reduced motion switched on mid-session: settle everything.
    const mq = window.matchMedia(REDUCED);
    const onReduce = () => {
      if (mq.matches) document.querySelectorAll("[data-motion]").forEach(el => setState(el, "done"));
    };

    document.addEventListener("animationend", onEnd);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    mq.addEventListener?.("change", onReduce);
    return () => {
      mo.disconnect();
      if (queued) cancelAnimationFrame(queued);
      document.removeEventListener("animationend", onEnd);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener?.("change", onReduce);
    };
  }, []);
  return null;
}
