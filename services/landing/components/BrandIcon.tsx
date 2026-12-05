import type {CSSProperties} from "react";
export function BrandIcon({name,size=18}:{name:string;size?:18|72}){return <span className={`brand-icon ${size===72?"brand-icon-large":""}`} data-icon={name} aria-hidden="true" style={{"--icon-mask":`url(/icons/${name}-light.svg)`} as CSSProperties}/>}
