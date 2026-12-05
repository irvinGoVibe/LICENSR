import Link from "next/link";
import { footerContacts, footerNav, headerCta, primaryNav } from "@/content/site";
import { LogoIntroMark } from "./motion/LogoIntroMark";
import { FooterNavigation } from "./nav/FooterNavigation";
import { SiteHeader } from "./nav/SiteHeader";
import { SectionIndex } from "./nav/SectionIndex";
import { StickySplitGuard } from "./nav/StickySplitGuard";

function Brand({ name }: { name: string }) {
  const endorsement = name === "evallens-logo";
  return (["light", "dark"] as const).map(theme => (
    <img key={theme} className={`brand-${theme}`} src={`/brand/${name}-${theme}.svg`}
      alt="" width={endorsement ? 720 : 495} height={endorsement ? 249 : 90} />
  ));
}

export function Header() {
  return <>
    <SiteHeader groups={primaryNav} verify={headerCta}>
      <span className="header-lockup-full"><Brand name="licensr-by-evallens-color" /><LogoIntroMark /></span>
      <span className="header-logo-mobile">
        <img className="brand-light" src="/brand/licensr-logo-horizontal-color-light-rgb.svg" alt="" width="333" height="85" />
        <img className="brand-dark" src="/brand/licensr-logo-horizontal-color-dark-rgb.svg" alt="" width="333" height="85" />
        <LogoIntroMark variant="horizontal" />
      </span>
    </SiteHeader>
    <SectionIndex />
    <StickySplitGuard />
  </>;
}

export function Footer() {
  return <footer className="footer">
    <div className="footer-identity">
      <Link prefetch={false} href="/" aria-label="Licensr"><img src="/brand/licensr-logo-horizontal-color-dark-rgb.svg" alt="" width="333" height="85" /></Link>
      <p>Trust, made inspectable.</p>
      <a href="https://www.evallens.io/" rel="nofollow" aria-label="EvalLens" className="footer-brand">
        <span>Powered by</span><Brand name="evallens-logo" />
      </a>
    </div>
    <FooterNavigation groups={[...footerNav, { title: "Contact", links: footerContacts }]} />
  </footer>;
}
