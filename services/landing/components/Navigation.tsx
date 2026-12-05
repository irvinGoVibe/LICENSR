"use client";
import Link from "next/link";import {usePathname} from "next/navigation";export function Navigation({items}:{items:{href:string;label:string}[]}){const path=usePathname();return <nav className="desktop-nav" aria-label="Main navigation">{items.map(n=><Link prefetch={false} key={n.href} href={n.href} aria-current={path===n.href?"page":undefined}>{n.label}</Link>)}</nav>}
