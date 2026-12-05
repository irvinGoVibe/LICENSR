import { statSync } from "node:fs";
import { join } from "node:path";
import { Heading, Section } from "@/components";
import styles from "./page.module.css";
export const metadata = { title: "Brand kit | Licensr", description: "Licensr brand guidelines and approved logo files for light and dark backgrounds." };
const root = "/brand-kit/logobook/files/";
const groups = [
  { name: "Horizontal logo", folder: "svg", png: "png", prefix: "licensr-logo-horizontal", width: 333.38, height: 85 },
  { name: "Mark", folder: "svg", png: "png", prefix: "licensr-mark", width: 96, height: 96 },
  { name: "Certified on Licensr", folder: "compact", png: "compact", prefix: "licensr-certified-on-compact-h24", width: 171, height: 24 },
  { name: "By EvalLens", folder: "endorsement", png: "endorsement", prefix: "licensr-by-evallens", width: 495.47, height: 85 },
] as const;
function fileSize(path: string) { return `${(statSync(join(process.cwd(), "public", "brand-kit", "logobook", "files", path)).size / 1024).toFixed(1)} KB`; }
function filePath(group: typeof groups[number], theme: string, format: "svg" | "png") { return `${format === "svg" ? group.folder : group.png}/${group.prefix}-color-${theme}-rgb${format === "png" ? "@2x.png" : ".svg"}`; }
export default function BrandPage() {
  return <>
    <Section className={styles.hero}><p className={styles.kicker}>Licensr identity</p><Heading level={1}>Brand kit</Heading><p className="lead">The guidance and approved assets for presenting Licensr clearly and consistently.</p></Section>
    <Section className={styles.guides}><div><Heading>Guidelines</Heading><p>Explore the identity and the rules behind the mark.</p></div><div className={styles.guideLinks}><a href="/brand-kit/logobook/index.html"><span>Logo guide</span><small>Construction, color and use</small><b aria-hidden="true">↗</b></a><a href="/brand-kit/brandbook/index.html"><span>Brand book</span><small>Voice, typography and visual language</small><b aria-hidden="true">↗</b></a></div></Section>
    <Section id="downloads"><Heading>Logo downloads</Heading><p>Choose the artwork for the background where it will appear.</p><div className={`${styles.grid} card-grid card-grid--2`}>{groups.flatMap(group => ["light", "dark"].map(theme => { const svg=filePath(group,theme,"svg"), png=filePath(group,theme,"png"); return <article className={`${styles.card} card card--hover`} key={svg}><div className={`${styles.preview} ${theme === "dark" ? styles.dark : styles.light}`}><img src={root+svg} width={group.width} height={group.height} alt={`${group.name}, for ${theme} backgrounds`} /></div><div className={styles.cardBody}><h3>{group.name}</h3><p>For {theme} backgrounds</p><div className={styles.files}><a href={root+svg} download>SVG · {fileSize(svg)}</a><a href={root+png} download>PNG · {fileSize(png)}</a></div></div></article>; }))}</div><p className={styles.extras}><a href={`${root}derivatives/favicon/favicon.svg`} download>Favicon SVG · {fileSize("derivatives/favicon/favicon.svg")}</a> <a href={`${root}derivatives/motion/licensr-logo-intro-color-light-1080p.mp4`} download>Logo intro MP4 · {fileSize("derivatives/motion/licensr-logo-intro-color-light-1080p.mp4")}</a></p></Section>
    <Section className={styles.rules}><div><Heading>Using the identity</Heading><p>Use the approved “by EvalLens” lockup as supplied, with its proportions and spacing intact.</p></div><ul><li>Do not recolor the logo.</li><li>Do not use the asterisk alone as the logo.</li><li>Keep clear space around the mark and lockup.</li></ul></Section>
    <Section><Heading>Press and contact</Heading><p>For brand or press enquiries, contact EvalLens.</p><div className={styles.contacts}><a href="mailto:hello@evallens.io">hello@evallens.io</a><a href="https://calendly.com/evallens/30min">Book a 30-min call</a><a href="https://www.evallens.io/company">About EvalLens</a></div></Section>
  </>;
}
