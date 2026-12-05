"use client";
import {useState} from "react";
import {LicensrMark} from "./marks";

export type OrbitNode={id:string;label:string;caption:string};
type Ring={id:string;name:string;rx:number;ry:number;angles:number[];nodes:OrbitNode[]};

// Diagram space matches the CSS aspect ratio of .sc-orbit__stage (1200 x 640).
const W=1200,H=640,CX=W/2,CY=H/2,TILT=-12*Math.PI/180;
function place(rx:number,ry:number,deg:number){const a=deg*Math.PI/180;const x=rx*Math.cos(a),y=ry*Math.sin(a);return {left:`${((CX+x*Math.cos(TILT)-y*Math.sin(TILT))/W*100).toFixed(3)}%`,top:`${((CY+x*Math.sin(TILT)+y*Math.cos(TILT))/H*100).toFixed(3)}%`}}

export function OrbitDiagram({roles,stack}:{roles:OrbitNode[];stack:OrbitNode[]}){
 const rings:Ring[]=[{id:"roles",name:"Roles",rx:300,ry:150,angles:[205,330,92],nodes:roles},{id:"stack",name:"Built on",rx:540,ry:262,angles:[160,248,18,300],nodes:stack}];
 const all=[...roles,...stack];const [active,setActive]=useState(all[0].id);const current=all.find(n=>n.id===active)??all[0];
 return <div className="sc-orbit">
  <div className="sc-orbit__stage">
   <svg className="sc-orbit__rings" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">{rings.map(r=><ellipse key={r.id} cx={CX} cy={CY} rx={r.rx} ry={r.ry} transform={`rotate(${TILT*180/Math.PI} ${CX} ${CY})`} vectorEffect="non-scaling-stroke"/>)}</svg>
   <LicensrMark className="sc-orbit__mark"/>
   {rings.map(r=><div className="sc-orbit__group" key={r.id}>
    <p className="sc-orbit__group-name" id={`orbit-${r.id}`}>{r.name}</p>
    <ul className="sc-orbit__list" aria-labelledby={`orbit-${r.id}`}>{r.nodes.map((n,i)=><li className="sc-orbit__item" key={n.id} style={place(r.rx,r.ry,r.angles[i]??i*90)} data-active={n.id===active||undefined}>
     <button type="button" className="sc-orbit__node" data-node={n.id} aria-describedby={`orbit-cap-${n.id}`} onMouseEnter={()=>setActive(n.id)} onFocus={()=>setActive(n.id)} onClick={()=>setActive(n.id)}>{n.label}</button>
     <span className="sc-orbit__item-caption" id={`orbit-cap-${n.id}`}>{n.caption}</span>
    </li>)}</ul>
   </div>)}
  </div>
  <p className="sc-orbit__caption" aria-hidden="true"><span className="sc-orbit__caption-label">{current.label}</span><span>{current.caption}</span></p>
 </div>;
}
