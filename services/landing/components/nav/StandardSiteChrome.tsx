"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function StandardSiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const programmePage = pathname === "/methodologies" || pathname.startsWith("/methodologies/");
  return programmePage ? null : children;
}
