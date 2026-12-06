"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { NavGroup, NavLink } from "@/content/site";
import { ThemeToggle } from "../ThemeToggle";
import { DesktopGroups, GroupLinks } from "./DesktopGroups";

export function SiteHeader({ groups, programmes, verify, children }: {
  groups: NavGroup[];
  programmes: NavLink;
  verify: NavLink;
  children: ReactNode;
}) {
  const path = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    setHidden(false);
    let previous = window.scrollY;
    function scroll() {
      const y = Math.max(0, window.scrollY);
      if (Math.abs(y - previous) < 6 && y > 0) return;
      setHidden(y > (header.current?.offsetHeight ?? 0) && y > previous);
      previous = y;
    }
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [path]);

  useEffect(() => {
    if (!menuOpen) return;
    const background = document.querySelectorAll<HTMLElement>("main, body > footer, .skip");
    background.forEach(node => { node.inert = true; });
    const desktop = window.matchMedia("(min-width: 900px)");
    function resize() { if (desktop.matches) setMenuOpen(false); }
    desktop.addEventListener("change", resize);
    return () => {
      background.forEach(node => { node.inert = false; });
      desktop.removeEventListener("change", resize);
    };
  }, [menuOpen]);

  function menuKeys(event: KeyboardEvent<HTMLElement>) {
    if (!menuOpen) return;
    if (event.key === "Escape") {
      setMenuOpen(false);
      trigger.current?.focus();
    }
    if (event.key === "Tab") {
      const links = event.currentTarget.querySelectorAll<HTMLAnchorElement>("#site-nav-mobile a");
      const first = event.currentTarget.querySelector<HTMLAnchorElement>(".lockup");
      const last = links[links.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }

  const programmePage = path === programmes.href;
  const programmeDetail = path.startsWith(`${programmes.href}/`);
  const programmesLink = <Link className="site-nav-trigger site-nav-direct" href={programmes.href} prefetch={false}
    aria-current={programmePage ? "page" : programmeDetail ? "location" : undefined}
    onClick={() => setMenuOpen(false)}>
    <span>{programmes.label}</span>
  </Link>;

  return <header className="header site-header" ref={header} data-hidden={hidden || undefined}
    role={menuOpen ? "dialog" : undefined} aria-modal={menuOpen || undefined}
    aria-label={menuOpen ? "Site menu" : undefined} onKeyDown={menuKeys}>
    <Link href="/" className="lockup" aria-label="Licensr home" data-motion="logo-intro"
      aria-current={path === "/" ? "page" : undefined} onClick={() => setMenuOpen(false)}>{children}</Link>
    <DesktopGroups key={path} groups={groups} path={path}>{programmesLink}</DesktopGroups>
    <div className="site-nav-actions">
      <a className="button secondary site-nav-verify" href={verify.href}>{verify.label}<span className="button-arrow" aria-hidden="true">↗</span></a>
      <span className="site-nav-theme">
        <ThemeToggle />
        <svg className="theme-sun" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </svg>
        <svg className="theme-moon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.5 14.2A8.8 8.8 0 0 1 9.8 3.5a8.8 8.8 0 1 0 10.7 10.7Z" />
        </svg>
      </span>
    </div>
    <button className="site-nav-menu" type="button" ref={trigger} aria-expanded={menuOpen}
      aria-controls="site-nav-mobile" aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen(!menuOpen)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={menuOpen ? "M6 6l12 12M6 18 18 6" : "M3 7h18M3 12h18M3 17h18"} /></svg>
    </button>
    <nav id="site-nav-mobile" className="site-nav-mobile" aria-label="Main navigation" hidden={!menuOpen}>
      {programmesLink}
      {groups.map(group => <div key={group.title}>
        <p className="site-nav-caption">{group.title}</p>
        <GroupLinks group={group} path={path} onChoose={() => setMenuOpen(false)} />
      </div>)}
    </nav>
  </header>;
}
