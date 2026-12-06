import type {ReactNode} from "react";
import {FrameWithGaps} from "./FrameWithGaps";
// W15d: persona hero objects in the Agent Certificate passport style (same classes, no second visual language):
// featured frame with gaps, glyph + caps kicker + title, two-column field grid, one orange status element, small footer.
export type DocField={label:string;value:ReactNode;accent?:boolean;wide?:boolean};
export function DocObject({glyph,kicker,title,status,fields,foot,className=""}:{glyph:ReactNode;kicker:string;title:string;status?:ReactNode;fields:DocField[];foot?:ReactNode;className?:string}){
 return <article className={`passport card card--featured doc-object ${className}`}><FrameWithGaps motion={false}/>
  <div className="passport-head"><div className="passport-title">{glyph}<div><span className="passport-overline">{kicker}</span><strong>{title}</strong></div></div>{status}</div>
  <dl className="passport-fields">{fields.map(f=><div key={f.label} className={f.wide?"passport-uid":undefined}><dt>{f.label}</dt><dd className={f.accent?"passport-accent":""}>{f.value}</dd></div>)}</dl>
  {foot&&<div className="passport-foot doc-object__foot">{foot}</div>}
 </article>;
}
const line={fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round" as const,strokeLinejoin:"round" as const,vectorEffect:"non-scaling-stroke" as const};
/** Brand glyphs from the logobook masters: flag, open four-point star, route split (two arrows), arrow route. */
export function DocGlyph({name}:{name:"flag"|"star"|"split"|"route"}){
 if(name==="flag")return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 8v32" {...line}/><path d="M12 9 34 18.5 12 28Z" fill="currentColor"/></svg>;
 if(name==="star")return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M15 32 6 26l12-7 6-13 6 13 12 7-12 7-6 9-5-7" {...line}/></svg>;
 if(name==="split")return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M4 24h10a5 5 0 0 0 5-5v-3a5 5 0 0 1 5-5h12M14 24a5 5 0 0 1 5 5v3a5 5 0 0 0 5 5h12" {...line}/><path d="M36 6.5 43 11l-7 4.5ZM36 32.5 43 37l-7 4.5Z" fill="currentColor"/></svg>;
 return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 24h30" {...line}/><path d="M34 18.5 43 24l-9 5.5Z" fill="currentColor"/><path d="M5 12v24" {...line}/></svg>;
}
/** Status chip with the passport semantics: ink chip with an orange star (go), orange chip (stop or the key step). */
export function DocChip({children,tone="ink"}:{children:ReactNode;tone?:"ink"|"accent"}){return <span className={`passport-status ${tone==="ink"?"valid":"revoked"}`}><span className="passport-status-star" aria-hidden="true">✦</span><span>{children}</span></span>}
/** Step row for the foot: one current step in orange. */
export function DocSteps({steps,current}:{steps:string[];current:number}){return <ol className="doc-steps" aria-label="Steps">{steps.map((s,i)=><li key={s} aria-current={i===current?"step":undefined} className={i===current?"is-current":""}>{s}</li>)}</ol>}
