"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { NavGroup } from "@/content/site";

export function GroupLinks({ group, path, onChoose }: { group: NavGroup; path: string; onChoose: () => void }) {
  return <ul className="site-nav-list">
    {group.links.map(link => <li key={link.href}>
      <Link prefetch={false} href={link.href} aria-current={path === link.href ? "page" : undefined} onClick={onChoose}>
        <span>{link.label}</span>{link.external && <span aria-hidden="true">↗</span>}
      </Link>
    </li>)}
  </ul>;
}

export function DesktopGroups({ groups, path, children }: { groups: NavGroup[]; path: string; children: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const pinned = useRef(false);
  const nav = useRef<HTMLElement>(null);

  function close() {
    pinned.current = false;
    setOpen(null);
  }

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!nav.current?.contains(event.target as Node)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (nav.current?.contains(document.activeElement)) {
        nav.current.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
      }
      close();
    }
    const desktop = window.matchMedia("(min-width: 900px)");
    desktop.addEventListener("change", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      desktop.removeEventListener("change", close);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <nav ref={nav} className="site-nav-desktop" aria-label="Main navigation">
    {groups.map(group => {
      const expanded = open === group.title;
      const id = `site-nav-${group.title.toLowerCase()}`;
      return <div className="site-nav-group" key={id}
        onPointerEnter={event => {
          if (event.pointerType !== "mouse" || expanded) return;
          pinned.current = false;
          setOpen(group.title);
        }}
        onPointerLeave={() => { if (!pinned.current) close(); }}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
        <button type="button" className="site-nav-trigger" aria-controls={id} aria-expanded={expanded}
          data-current={group.links.some(link => link.href === path) || undefined}
          onClick={() => {
            if (expanded && pinned.current) close();
            else {
              pinned.current = true;
              setOpen(group.title);
            }
          }}>
          <span>{group.title}</span><span className="site-nav-chevron" aria-hidden="true" />
        </button>
        <div id={id} className="site-nav-dropdown" hidden={!expanded}>
          <GroupLinks group={group} path={path} onChoose={close} />
        </div>
      </div>;
    })}
    {children}
  </nav>;
}
