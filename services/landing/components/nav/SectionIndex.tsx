"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

const sections: Record<string, [string, string][]> = {
  "/methodology": [
    ["scope", "Scope"], ["requirements", "Requirements"], ["stand", "Stand"], ["situations", "Situations"],
    ["today", "Today"], ["limits", "Limits"], ["cta", "Bring a methodology"],
  ],
  "/proof": [
    ["certificate", "Certificate"], ["chain", "Chain"], ["contracts", "Contracts"], ["e2e", "End-to-end"],
    ["sandbox", "Sandbox"], ["log", "Assessment log"], ["planned", "Planned"], ["source", "Source"],
  ],
  "/how-it-works": [
    ["roles", "Roles"], ["journey", "Journey"], ["records", "Records"], ["agent-version", "Agent version"],
    ["check", "Verification"], ["access", "Access"], ["demo", "Demo"], ["glossary", "Glossary"],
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
  return createPortal(<div className="site-index-track">
    {entries.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
  </div>, host);
}
