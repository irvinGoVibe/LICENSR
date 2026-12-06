"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

const sections: Record<string, [string, string][]> = {
  "/methodology": [
    ["scope", "Scope"], ["requirements", "Requirements"], ["stand", "Stand"], ["situations", "Situations"],
    ["limits", "Limits"], ["cta", "Bring a methodology"],
  ],
  "/proof": [
    ["certificate", "Certificate"], ["chain", "Chain"], ["contracts", "Contracts"], ["e2e", "End-to-end"],
    ["test-runs", "Test runs"], ["log", "Assessment log"], ["source", "Source"],
  ],
  "/how-it-works": [
    ["roles", "Roles"], ["journey", "Journey"], ["records", "Records"], ["agent-version", "Agent version"],
    ["check", "Verification"], ["access", "Access"], ["run", "See it run"], ["glossary", "Glossary"],
  ],
};

export function SectionIndex() {
  const path = usePathname();
  const entries = sections[path];
  const [host, setHost] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const main = document.getElementById("main");
    if (!main || !entries) return;
    const container = document.createElement("nav");
    container.className = "site-section-index";
    container.setAttribute("aria-label", "On this page");

    // Pages own their heroes. Mount beside the hero band so sticky positioning spans the route.
    function attach() {
      const firstSection = main?.querySelector(`section[id="${entries[0][0]}"]`);
      const heroBand = firstSection?.closest(".m-route")?.querySelector("section#hero")?.closest(".band");
      if (!heroBand) return false;
      heroBand.after(container);
      setHost(container);
      return true;
    }

    const observer = new MutationObserver(() => { if (attach()) observer.disconnect(); });
    if (!attach()) observer.observe(main, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      container.remove();
      setHost(null);
    };
  }, [entries]);

  if (!host || !entries) return null;
  // Keyboard focus can land on a chip that is only a few pixels inside the faded edge; scroll the row so the whole chip
  // clears the 40 px fade (the browser treats a partly visible chip as already in view).
  const onFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const track = e.currentTarget, chip = e.target as HTMLElement;
    if (chip.tagName !== "A") return;
    const fade = 48, c = chip.getBoundingClientRect(), t = track.getBoundingClientRect();
    const left = c.left - t.left + track.scrollLeft, right = left + c.width;
    if (right > track.scrollLeft + track.clientWidth - fade) track.scrollLeft = right - track.clientWidth + fade;
    else if (left < track.scrollLeft + fade) track.scrollLeft = Math.max(0, left - fade);
  };
  return createPortal(<div className="site-index-track" onFocus={onFocus}>
    {entries.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </div>, host);
}
