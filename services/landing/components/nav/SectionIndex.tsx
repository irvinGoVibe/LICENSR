"use client";

import { useEffect, useState, type CSSProperties } from "react";

export function SectionIndex({ entries }: { entries: readonly (readonly [id: string, label: string])[] }) {
  const [active, setActive] = useState(entries[0]?.[0]);

  useEffect(() => {
    const targets = entries.map(([id]) => document.getElementById(id)).filter(target => target !== null);
    if (!targets.length) return;
    let frame: number | null = null;

    function update() {
      const root = document.documentElement;
      const scrollPadding = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      const activationLine = scrollPadding + 24;
      const atBottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 1;
      const reached = atBottom ? targets.at(-1) : targets.findLast(target => target.getBoundingClientRect().top <= activationLine);
      setActive(reached?.id ?? targets[0].id);
    }

    function schedule() {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        update();
      });
    }

    function syncHash() {
      const anchor = document.getElementById(window.location.hash.slice(1));
      const section = anchor && targets.findLast(target => target.contains(anchor));
      if (!anchor || !section) {
        update();
        return;
      }

      const collapsed = anchor.closest<HTMLDetailsElement>("details:not([open])");
      if (collapsed) {
        collapsed.open = true;
        anchor.scrollIntoView();
      }
      setActive(section.id);
    }

    syncHash();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", syncHash);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", syncHash);
    };
  }, [entries]);

  if (!entries.length) return null;

  const columns = {
    "--tab-columns": entries.length,
    "--tab-tablet-columns": entries.length > 4 ? Math.ceil(entries.length / 2) : entries.length,
  } as CSSProperties;

  return (
    <nav className="site-section-index ink-band" aria-label="On this page">
      <div className="tab-strip site-index-track" style={columns}>
        {entries.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}>{label}</a>
        ))}
      </div>
    </nav>
  );
}
