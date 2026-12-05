"use client";
import {useEffect,useState} from "react";
import {certificateStampAt,type PublicCertificate} from "@/content/certificate-status";
// /acceptors hero: status and decision for the live certificate, computed with the passport helper on the client.
export function AccessDecisionStatus({record,part}:{record:PublicCertificate;part:"status"|"decision"}){
 const [stamp,setStamp]=useState(()=>certificateStampAt(record,new Date(record.checkedAt)));
 useEffect(()=>{const update=()=>setStamp(certificateStampAt(record));update();const remaining=Date.parse(record.expiresAt)-Date.now();if(remaining>0){const t=setTimeout(update,Math.min(remaining+10,2147483647));return()=>clearTimeout(t)}},[record]);
 const admit=stamp.status==="valid";
 if(part==="status")return <>{stamp.label}</>;
 return <span className={`passport-status ${admit?"valid":"revoked"}`}><span className="passport-status-star" aria-hidden="true">✦</span><span>{admit?"Admit":"Refuse"}</span></span>;
}
