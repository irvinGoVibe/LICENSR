"use client";
import Link from "next/link";import {usePathname} from "next/navigation";import {primaryNav} from "@/content/site";export function Navigation(){const path=usePathname();return <nav className="desktop-nav" aria-label="Main navigation">{primaryNav.map(n=><Link key={n.href} href={n.href} aria-current={path===n.href?"page":undefined}>{n.label}</Link>)}</nav>}
