// Small line illustrations for step cards, drawn in the brand line style (SITE-RULES §4, §8):
// frame with gaps, the mark star, route arrows. 1.5 px non-scaling stroke, round ends, ink only:
// the orange digit in the step circle is the card's single accent.
const frame=(x:number,y:number,w:number,h:number,r=6)=>`M${x+w/3} ${y}H${x+w-r}A${r} ${r} 0 0 1 ${x+w} ${y+r}V${y+h*0.47}M${x} ${y+h*0.18}V${y+h-r}A${r} ${r} 0 0 0 ${x+r} ${y+h}H${x+w*0.72}`;
const head=(x:number,y:number)=>`M${x-7} ${y-4.5}L${x} ${y}L${x-7} ${y+4.5}Z`;
const STAR="M15 32 6 26l12-7 6-13 6 13 12 7-12 7-6 9-5-7";

const glyphs:Record<string,{lines:string;heads?:string;star?:boolean}>={
 methodology:{lines:`${frame(18,6,40,36)}M26 17h20M26 24h24M26 31h14`},
 accreditation:{lines:`${frame(18,6,40,36)}M29 24l5 5 10-10`},
 application:{lines:`${frame(34,6,30,36)}M8 24h33`,heads:head(46,24)},
 assessment:{lines:`${frame(18,6,40,36)}M26 17h4M34 17h14M26 24h4M34 24h18M26 31h4M34 31h10`},
 certificate:{lines:frame(18,4,40,40),star:true},
 issuance:{lines:frame(18,4,40,40),star:true},
 access:{lines:"M8 24h16a6 6 0 0 0 6-6v-2a6 6 0 0 1 6-6h17M24 24a6 6 0 0 1 6 6v2a6 6 0 0 0 6 6h17",heads:`${head(60,10)}${head(60,38)}`},
 request:{lines:`${frame(8,12,20,24,4)}M34 24h24`,heads:head(64,24)},
 check:{lines:`${frame(18,6,40,36)}M28 18h16M28 24h16M28 30h9M39 30l3 3 6-6`},
 refusal:{lines:"M8 24h34M54 12v24",heads:head(48,24)},
 admission:{lines:`${frame(30,6,30,36)}M6 24h52`,heads:head(64,24)},
};
const alias:Record<string,string>={"access decision":"access","check and access":"access"};

export function StepGlyph({title}:{title:string}){
 const key=title.toLowerCase();const g=glyphs[alias[key]||key];
 if(!g)return null;
 return <svg className="step-glyph" viewBox="0 0 72 48" aria-hidden="true" focusable="false">
  <path d={g.lines} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
  {g.heads&&<path d={g.heads} fill="currentColor"/>}
  {g.star&&<path d={STAR} transform="translate(24.8 10.8) scale(.55)" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>}
 </svg>;
}
