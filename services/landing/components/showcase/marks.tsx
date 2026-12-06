// Inline copies of logobook masters (logobook/files/elements/licensr-star-*.svg and
// logobook/files/svg/licensr-mark-color-*.svg). Colours come from theme tokens, so one
// SVG serves light, dark and ink bands.

/** Open four-point star from the star element master, drawn as an orange outline. */
export function StarOutline({className}:{className?:string}){
 return <svg className={className} viewBox="-1 -1 16 16" aria-hidden="true" focusable="false"><path d="M7 0q2 5 7 7-5 2-7 7-2-5-7-7 5-2 7-7" fill="none" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/></svg>;
}

/** Full Licensr mark, colour version (accent + ink). */
export function LicensrMark({className}:{className?:string}){
 return <svg className={className} viewBox="0 0 96 96" role="img" aria-label="Licensr" focusable="false">
  <path className="sc-mark-accent" d="M28 12h36a12 12 0 0 1 12 12v20h-8V24q0-6-4-6H28a3 3 0 0 1 0-6"/>
  <path className="sc-mark-ink" d="M4 28q0-4 4-4t4 4v40q0 6 4 6h40a3 3 0 0 1 0 6H16A12 12 0 0 1 4 68Z"/>
  <path className="sc-mark-accent" d="m4 8 16 7-16 7Zm62 36h14l-8 12Z"/>
  <path className="sc-mark-line" strokeWidth="6" d="m28 51-8-5 13-8 7-14 7 14 13 8-13 8-7 14-5-9"/>
  <g className="sc-mark-line" strokeWidth="2.5"><path d="m72.432 83.412.5 8.045 3.345-2.967 3.933 3.087-1.189-8.688m1.152-.723 4.608 7.151 1.863-4.64 4.122-.07-4.464-5.843"/><path strokeLinecap="round" d="M72.894 60.409c2.898-.777 3.416 1.155 6.313.379s4.123-.07 4.9 2.828 2.708 2.38 3.484 5.278-1.155 3.416-.379 6.313-.896 4.382-3.794 5.158-1.414 2.45-4.312 3.226-3.416-1.155-6.313-.379-4.123.07-4.9-2.828-2.708-2.38-3.484-5.278 1.155-3.416.379-6.313.896-4.382 2.828-4.9 2.38-2.708 5.278-3.484"/></g>
  <path className="sc-mark-accent" d="M76 65q2 5 7 7-5 2-7 7-2-5-7-7 5-2 7-7"/>
 </svg>;
}

/** Line glyphs inside the inner-ring nodes, brand line style: 1.75 px non-scaling ink stroke, round joins.
 *  issuers: the open four-point star of the seal (the node outline is the seal itself). services: a gate, an open door in a
 *  frame. Agents carry the label only: the node outline is the agent triangle. */
export function OrbitGlyph({name,className}:{name:string;className?:string}){
 const common={fill:"none",stroke:"currentColor",strokeWidth:1.75,strokeLinecap:"round" as const,strokeLinejoin:"round" as const,vectorEffect:"non-scaling-stroke" as const};
 if(name==="issuers")return <svg className={className} viewBox="-1 -1 16 16" aria-hidden="true" focusable="false"><path {...common} d="M7 0q2 5 7 7-5 2-7 7-2-5-7-7 5-2 7-7"/></svg>;
 if(name==="services")return <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false"><g {...common}><path d="M7 27V5h18v22M4 27h24"/><path d="M7 5l10 3v21.5L7 27"/><path d="M14 17.5v1.5"/></g></svg>;
 return null;
}

// Master paths of the mark (logobook/files/svg/licensr-mark-color-*.svg, viewBox 0 0 96 96).
const ROUTE="M28 12h36a12 12 0 0 1 12 12v20h-8V24q0-6-4-6H28a3 3 0 0 1 0-6";
const FRAME_L="M4 28q0-4 4-4t4 4v40q0 6 4 6h40a3 3 0 0 1 0 6H16A12 12 0 0 1 4 68Z";
const TRI="m4 8 16 7-16 7Z";
const ARROW="m66 44h14l-8 12Z";
const BIG_STAR="m28 51-8-5 13-8 7-14 7 14 13 8-13 8-7 14-5-9";
const TAILS="m72.432 83.412.5 8.045 3.345-2.967 3.933 3.087-1.189-8.688m1.152-.723 4.608 7.151 1.863-4.64 4.122-.07-4.464-5.843";
const RING="M72.894 60.409c2.898-.777 3.416 1.155 6.313.379s4.123-.07 4.9 2.828 2.708 2.38 3.484 5.278-1.155 3.416-.379 6.313-.896 4.382-3.794 5.158-1.414 2.45-4.312 3.226-3.416-1.155-6.313-.379-4.123.07-4.9-2.828-2.708-2.38-3.484-5.278 1.155-3.416.379-6.313.896-4.382 2.828-4.9 2.38-2.708 5.278-3.484";
const SEAL_STAR="M76 65q2 5 7 7-5 2-7 7-2-5-7-7 5-2 7-7";

/** Rounded polygon: each corner is cut r units along both edges and joined with a quadratic curve through the vertex. */
function roundedPolygon(pts:[number,number][],r:number){
 const f=(v:number)=>+v.toFixed(2);
 return pts.map(([cx,cy],i)=>{const [px,py]=pts[(i+pts.length-1)%pts.length],[nx,ny]=pts[(i+1)%pts.length];
  const l1=Math.hypot(px-cx,py-cy),l2=Math.hypot(nx-cx,ny-cy);
  return `${i?"L":"M"}${f(cx+(px-cx)/l1*r)} ${f(cy+(py-cy)/l1*r)}Q${cx} ${cy} ${f(cx+(nx-cx)/l2*r)} ${f(cy+(ny-cy)/l2*r)}`}).join("")+"Z";
}

/** Node outlines (W23), drawn in a 100 x 100 box over the node button; the button stays the hit area.
 *  agents: the agent triangle (the flag of the mark), centroid on the node centre, tip slightly past the box.
 *  issuers: the seal of the mark, rosette ring with its ribbons (the ribbons hang below the box).
 *  services: a door frame with the brand frame gaps (top-left and bottom-right open, 67% x 58% arms as on cards).
 *  tile: a rounded-square tile for partners. fill paints the field colour under the outline, line is the 1 px stroke. */
const SEAL_T="translate(50 50) scale(3.64) translate(-76 -72)";
const SHAPES:Record<string,{fill:string;line?:string;tails?:boolean;t?:string}>={
 agents:{fill:roundedPolygon([[20,0],[110,50],[20,100]],12)},
 issuers:{fill:RING,tails:true,t:SEAL_T},
 services:{fill:"M18 4h64a14 14 0 0 1 14 14v64a14 14 0 0 1-14 14H18A14 14 0 0 1 4 82V18A14 14 0 0 1 18 4Z",line:"M37 4h45a14 14 0 0 1 14 14v44M4 42v40a14 14 0 0 0 14 14h45"},
 tile:{fill:"M24 6h52a18 18 0 0 1 18 18v52a18 18 0 0 1-18 18H24A18 18 0 0 1 6 76V24A18 18 0 0 1 24 6Z"},
};
export function OrbitShape({kind,className}:{kind:string;className?:string}){
 const s=SHAPES[kind]??SHAPES.tile;
 return <svg className={className} viewBox="0 0 100 100" overflow="visible" aria-hidden="true" focusable="false"><g transform={s.t}>
  <path className="sc-orbit__shape-fill" d={s.fill}/>
  <path className="sc-orbit__shape-line" d={s.line??s.fill} vectorEffect="non-scaling-stroke"/>
  {s.tails&&<path className="sc-orbit__shape-line" d={TAILS} vectorEffect="non-scaling-stroke"/>}
 </g></svg>;
}

/** The Licensr mark in the centre of the orbit, animated in code (W23). Choreography of the approved logo intro
 *  (video-gen 046 LogoIntro.tsx, part A, 60 fps timing in tokens.ts): the orange flag triangle grows in, the orange route
 *  is drawn from the flag along the top and down, the ink frame corner is drawn, the big star is drawn as one line, the
 *  arrowhead lands, then the seal: as in the word intro the small orange star falls in from above and settles with a small
 *  bounce, the seal ring with ribbons pops in around it, and a glint runs along the orange route. Whole mark drifts 1.05 to 1.
 *  Pure SVG + CSS (transform, opacity, stroke-dashoffset). The markup alone, and data-run unset (no JS, reduced motion),
 *  is the static final mark. OrbitDiagram sets data-run: armed (first frame, held), play, out (fade before a replay). */
export function AnimatedMark({className,id}:{className?:string;id:string}){
 const pen={fill:"none",stroke:"#fff",strokeWidth:14,strokeLinecap:"round" as const,pathLength:1};
 return <svg className={`am ${className??""}`} viewBox="0 0 96 96" overflow="visible" aria-hidden="true" focusable="false">
  <defs>
   <mask id={`${id}-route`} maskUnits="userSpaceOnUse" x="-50" y="-50" width="200" height="200"><path className="am-pen am-pen--route" d="M25 15H64Q72 15 72 23V45" {...pen}/></mask>
   <mask id={`${id}-frame`} maskUnits="userSpaceOnUse" x="-50" y="-50" width="200" height="200"><path className="am-pen am-pen--frame" d="M8 24V68Q8 77 17 77H58" {...pen}/></mask>
   <clipPath id={`${id}-orange`}><path d={ROUTE}/><path d={TRI}/><path d={ARROW}/></clipPath>
  </defs>
  <g className="am-cam">
   <path className="sc-mark-ink" d={FRAME_L} mask={`url(#${id}-frame)`}/>
   <path className="sc-mark-line am-bigstar" strokeWidth="6" d={BIG_STAR} pathLength={1}/>
   <path className="sc-mark-accent" d={ROUTE} mask={`url(#${id}-route)`}/>
   <g className="am-tri"><path className="sc-mark-accent" d={TRI}/></g>
   <g className="am-arrow"><path className="sc-mark-accent" d={ARROW}/></g>
   <g clipPath={`url(#${id}-orange)`}><path className="am-glint" d="M2 15H64Q72 15 72 23V56" pathLength={1} fill="none" strokeWidth="18" strokeLinecap="round"/></g>
   <g className="am-seal sc-mark-line" strokeWidth="2.5"><path d={TAILS}/><path strokeLinecap="round" d={RING}/></g>
   <g className="am-sealstar"><path className="sc-mark-accent" d={SEAL_STAR}/></g>
  </g>
 </svg>;
}
