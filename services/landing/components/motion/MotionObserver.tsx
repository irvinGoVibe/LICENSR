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
const LINE_MAX_MS = 600; // DESIGN.md: one route = 600ms
const LOGO_MS = 1500;
// Dense thresholds: every ratio we test against (0.4, 0.9, tall-target fractions) gets a callback.
const THRESHOLDS = Array.from({length: 21}, (_, i) => i / 20);

const bound = new WeakSet<Element>();
const logs = new Set<Element>();
const timers = new WeakMap<Element, number>();
const observers = new Set<IntersectionObserver>();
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

function clearTimer(el: Element) {
  const t = timers.get(el);
  if (t) window.clearTimeout(t);
  timers.delete(el);
}

/** Visible enough: `ratio` of the target, or `ratio` of the viewport when the target is taller. */
function inView(e: IntersectionObserverEntry, ratio: number) {
  if (!e.isIntersecting) return false;
  const vh = e.rootBounds?.height || window.innerHeight;
  return e.intersectionRatio >= ratio - 0.001 || e.intersectionRect.height >= vh * ratio;
}

function observeOnce(target: Element, ratio: number, run: () => void) {
  const io = new IntersectionObserver(
    entries => {
      for (const e of entries) {
        if (inView(e, ratio)) {
          io.disconnect();
          observers.delete(io);
          run();
          return;
        }
      }
    },
    {threshold: THRESHOLDS},
  );
  observers.add(io);
  io.observe(target);
}

function finishLog(log: Element) {
  clearTimer(log);
  if (log.getAttribute("data-motion-state") !== "done") setState(log, "done");
}

/** Per-line slot index and step, so a log of any length ends by LOG_MAX_MS. */
function layoutLog(el: Element) {
  const items = Array.from(el.children);
  const n = Math.max(1, items.length);
  const custom = Number(el.getAttribute("data-motion-step"));
  const step = Math.round(Math.min(custom > 0 ? custom : LOG_STEP_MS, LOG_MAX_MS / n));
  (el as HTMLElement).style.setProperty("--m-log-step", `${step}ms`);
  items.forEach((li, i) => (li as HTMLElement).style.setProperty("--m-i", String(i)));
  return step * n;
}

function playLog(el: Element) {
  clearTimer(el);
  const total = layoutLog(el);
  setState(el, "play");
  timers.set(el, window.setTimeout(() => finishLog(el), total + 40));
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
    const asked = Number(root.getAttribute("data-motion-group-dur"));
    const total = asked > 0 ? Math.min(asked, LINE_MAX_MS) : LINE_MAX_MS;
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
  // Observe the unscaled cell, not the word: the hidden word is scale(1.04) and can be
  // clipped by the plate, so its own ratio may never reach the threshold.
  observeOnce(el.parentElement || el, 0.9, () => setState(el, "play"));
}

function bindLog(el: Element) {
  logs.add(el);
  const path = location.pathname;
  const repeat = el.hasAttribute("data-motion-repeat");
  if (!repeat && logged.has(path)) return setState(el, "done");
  layoutLog(el);
  observeOnce(el, 0.4, () => {
    if (el.getAttribute("data-motion-state") === "done") return;
    if (!repeat && logged.has(path)) return finishLog(el);
    if (!repeat) logged.add(path);
    playLog(el);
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

/**
 * A log whose content changes after binding (Proof tabs: React reuses the same <ol> and
 * rewrites its lines) is shown complete, never replayed and never left half revealed.
 */
function settleChangedLogs(records: MutationRecord[]) {
  if (!logs.size) return;
  for (const log of logs) {
    if (!log.isConnected) {
      logs.delete(log);
      clearTimer(log);
      continue;
    }
    for (const r of records) {
      const t = r.target.nodeType === Node.ELEMENT_NODE ? (r.target as Element) : r.target.parentElement;
      if (t && log.contains(t)) {
        finishLog(log);
        layoutLog(log);
        break;
      }
    }
  }
}

/** End the logo intro for its whole group, so a later img swap (theme change) cannot restart it. */
function endLogoIntro(scope: Element | null) {
  if (scope?.getAttribute("data-m-intro") === "play") scope.removeAttribute("data-m-intro");
}

/** Restart one primitive (used by the /motion demo). */
export function replayMotion(container: Element) {
  const targets = container.matches("[data-motion]")
    ? [container]
    : Array.from(container.querySelectorAll("[data-motion]"));
  for (const el of targets) {
    clearTimer(el);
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
      if (kinds(el).includes("assessment-log")) playLog(el);
      else setState(el, "play");
    }
  });
}

export function MotionObserver() {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("m-ready");
    const safeScan = () => {
      try {
        scan(document);
      } catch {
        // Never leave content hidden because of a motion error.
        html.classList.remove("m-js");
      }
    };
    safeScan();

    // New routes, streamed content and tab panels: bind whatever appears.
    let queued = 0;
    const mo = new MutationObserver(records => {
      settleChangedLogs(records);
      if (queued) return;
      queued = requestAnimationFrame(() => {
        queued = 0;
        safeScan();
      });
    });
    mo.observe(document.body, {childList: true, subtree: true, characterData: true});

    // Logo intro on <html>: drop the flag once it has run (also covers an animationend missed before hydration).
    const introLeft = Math.max(0, LOGO_MS + 100 - performance.now());
    const introTimer = window.setTimeout(() => endLogoIntro(html), introLeft);

    // Animation end: drop to the static final state (clip-path and transform cleared).
    const onEnd = (e: AnimationEvent) => {
      const t = e.target as Element | null;
      if (!t) return;
      if (e.animationName === "m-logo-hold-mark") return endLogoIntro(t.closest("[data-m-intro]"));
      if (!(e.animationName === "m-line" || e.animationName === "m-stamp")) return;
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
      if (!mq.matches) return;
      document.querySelectorAll("[data-motion]").forEach(el => {
        clearTimer(el);
        setState(el, "done");
      });
      endLogoIntro(html);
    };

    document.addEventListener("animationend", onEnd);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    mq.addEventListener?.("change", onReduce);
    return () => {
      mo.disconnect();
      if (queued) cancelAnimationFrame(queued);
      window.clearTimeout(introTimer);
      observers.forEach(io => io.disconnect());
      observers.clear();
      logs.forEach(clearTimer);
      document.removeEventListener("animationend", onEnd);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener?.("change", onReduce);
    };
  }, []);
  return null;
}
