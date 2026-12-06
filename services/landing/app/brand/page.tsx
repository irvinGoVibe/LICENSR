import { statSync } from "node:fs";
import { join } from "node:path";
import { Band, Heading, Section, SectionHead, NumberedList } from "@/components";
import styles from "./page.module.css";
import { MEDIA_BASE } from "@/lib/media";
import siteMedia from "@/lib/site-media.json";
export const metadata = { title: "Brand kit | Licensr", description: "Licensr brand guidelines and approved logo files for light and dark backgrounds." };
const root = "/brand-kit/logobook/files/";
const groups = [
  { name: "Horizontal logo", folder: "svg", png: "png", prefix: "licensr-logo-horizontal", width: 333.38, height: 85 },
  { name: "Mark", folder: "svg", png: "png", prefix: "licensr-mark", width: 96, height: 96 },
  { name: "Certified on Licensr", folder: "compact", png: "compact", prefix: "licensr-certified-on-compact-h24", width: 171, height: 24 },
  { name: "By EvalLens", folder: "endorsement", png: "endorsement", prefix: "licensr-by-evallens", width: 495.47, height: 85 },
] as const;
// SVG files stay in Git (sized from disk at build). Raster files live in the Blob store under site/; their sizes come from
// lib/site-media.json, written from the upload result, so the build does not need the files.
const blobRoot = `${MEDIA_BASE}/site/brand-kit/logobook/files/`;
function kb(bytes: number) { return `${(bytes / 1024).toFixed(1)} KB`; }
function fileSize(path: string) {
  const blob = (siteMedia as Record<string, number>)[`brand-kit/logobook/files/${path}`];
  return kb(blob ?? statSync(join(process.cwd(), "public", "brand-kit", "logobook", "files", path)).size);
}
// Cross-origin links ignore the download attribute; ?download=1 makes Blob send Content-Disposition: attachment.
function pngHref(path: string) { return `${blobRoot}${path}?download=1`; }
function filePath(group: typeof groups[number], theme: string, format: "svg" | "png") { return `${format === "svg" ? group.folder : group.png}/${group.prefix}-color-${theme}-rgb${format === "png" ? "@2x.png" : ".svg"}`; }
const guides = [
  { title: "Logo guide", body: "Construction, color and use", href: "/brand-kit/logobook/index.html" },
  { title: "Brand book", body: "Voice, typography and visual language", href: "/brand-kit/brandbook/index.html" },
];
export default function BrandPage() {
  // W24: section standard. Light and ink bands alternate (hero, downloads, guidelines, identity, contact); cards sit on
  // the ink band in the dark-card style; guideline links are ruled rows, not grey cards.
  return <>
    <Band><Section id="hero" className={styles.hero}><p className="section-label">Licensr identity</p><Heading level={1}>Brand kit</Heading><p className="lead">The guidance and approved assets for presenting Licensr clearly and consistently.</p></Section></Band>
    <Band ink><Section id="downloads"><SectionHead title="Logo downloads" intro="Choose the artwork for the background where it will appear."/><div className={`${styles.grid} card-grid card-grid--2`}>{groups.flatMap(group => ["light", "dark"].map(theme => { const svg=filePath(group,theme,"svg"), png=filePath(group,theme,"png"); return <article className={`${styles.card} card`} key={svg}><div className={`${styles.preview} ${theme === "dark" ? styles.dark : styles.light}`}><img src={root+svg} width={group.width} height={group.height} alt={`${group.name}, for ${theme} backgrounds`} /></div><div className={styles.cardBody}><h3>{group.name}</h3><p>For {theme} backgrounds</p><div className={styles.files}><a href={root+svg} download>SVG · {fileSize(svg)}</a><a href={pngHref(png)} download>PNG · {fileSize(png)}</a></div></div></article>; }))}</div><p className={`section-note ${styles.extras}`}><a href={`${root}derivatives/favicon/favicon.svg`} download>Favicon SVG · {fileSize("derivatives/favicon/favicon.svg")}</a> <a href={`${MEDIA_BASE}/brand-kit/motion/licensr-logo-intro-color-light-1080p.mp4`} download>Logo intro MP4 · 318.3 KB</a></p></Section></Band>
    <Band><Section id="guidelines" className="section--split"><SectionHead title="Guidelines" intro="Explore the identity and the rules behind the mark."/><div className="section-body"><ol className="num-list num-list--links">{guides.map((g, i) => <li key={g.href}><a className="num-list__row num-list__row--link" href={g.href}><span className="num-list__n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><span className="num-list__main"><span className="num-list__title">{g.title}</span><span className="num-list__body">{g.body}</span></span><span className="num-list__go" aria-hidden="true">↗</span></a></li>)}</ol></div></Section></Band>
    <Band ink><Section id="identity" className="section--split"><SectionHead title="Using the identity" intro="Use the approved “by EvalLens” lockup as supplied, with its proportions and spacing intact."/><div className="section-body"><NumberedList items={[{ title: "Do not recolor the logo." }, { title: "Do not put the mark alone in place of the horizontal logo in a header." }, { title: "Keep clear space around the mark and lockup." }]} /></div></Section></Band>
    <Band accent><Section id="contact"><SectionHead title="Press and contact" intro="For brand or press enquiries, contact EvalLens."/><div className={styles.contacts}><a href="mailto:hello@evallens.io">hello@evallens.io</a><a href="https://calendly.com/evallens/30min">Book a 30-min call</a><a href="https://www.evallens.io/company">About EvalLens</a></div></Section></Band>
  </>;
}
