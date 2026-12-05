"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavGroup } from "@/content/site";

export function FooterNavigation({ groups }: { groups: NavGroup[] }) {
  const path = usePathname();
  return <nav className="footer-groups" aria-label="Footer">
    {groups.map(group => <div key={group.title}>
      <p className="footer-group-title">{group.title}</p>
      {group.links.map(link => <Link prefetch={false} href={link.href} key={link.href}
        rel={link.rel} aria-current={path === link.href ? "page" : undefined}>{link.label}</Link>)}
    </div>)}
  </nav>;
}
