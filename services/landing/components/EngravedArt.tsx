import type {CSSProperties} from "react";
export function EngravedArt({name,label,className=""}:{name:string;label:string;className?:string}){const vars={"--art-light":`url('/images/engraved/${name}-light.webp')`,"--art-dark":`url('/images/engraved/${name}-dark.webp')`} as CSSProperties;return <span className={`engraved-art ${className}`} style={vars} role="img" aria-label={label}/>}
