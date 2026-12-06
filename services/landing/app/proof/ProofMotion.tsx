"use client";

import { useRef, type ReactNode } from "react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import styles from "./proof.module.css";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export function ProofMotion({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const root = scope.current;
    if (!root) return;
    const art = root.querySelector<HTMLElement>("[data-proof-art]");
    const chain = root.querySelector<HTMLElement>("[data-proof-chain]");
    const guide = root.querySelector<HTMLElement>("[data-proof-guide]");
    const records = root.querySelector<HTMLElement>("[data-proof-records]");
    const media = gsap.matchMedia(root);

    if (art) {
      media.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(art, {
          scale: 0.975,
          opacity: 0.86,
          duration: 0.24,
          ease: "power2.out",
          scrollTrigger: { trigger: art, start: "top 90%", once: true },
        });
      });
    }

    if (chain && guide && records) {
      media.add("(min-width: 1280px) and (min-height: 760px) and (prefers-reduced-motion: no-preference)", () => {
        const travel = () => Math.max(0, records.offsetHeight - guide.offsetHeight);
        if (travel() < 64) return;

        ScrollTrigger.create({
          trigger: chain,
          pin: guide,
          pinSpacing: false,
          start: () => {
            const tokens = getComputedStyle(document.documentElement);
            const header = parseFloat(tokens.getPropertyValue("--site-header-height")) || 88;
            const index = parseFloat(tokens.getPropertyValue("--site-index-height")) || 58;
            return `top ${header + index + 32}px`;
          },
          end: () => `+=${travel()}`,
          invalidateOnRefresh: true,
        });
      });
    }

    return () => media.revert();
  }, { scope });

  return <div className={styles.page} ref={scope}>{children}</div>;
}
