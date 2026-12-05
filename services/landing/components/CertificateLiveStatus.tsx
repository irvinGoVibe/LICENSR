"use client";
import {useEffect,useState} from "react";
import {certificateStampAt,type AgentCertificate} from "@/content/proof";
export function CertificateLiveStatus({record}:{record:Omit<AgentCertificate,"source"|"sourceRelease">}) {
  const [stamp,setStamp]=useState(()=>certificateStampAt(record as AgentCertificate,new Date(record.checkedAt)));
  useEffect(()=>{const update=()=>setStamp(certificateStampAt(record as AgentCertificate));update();const remaining=Date.parse(record.expiresAt)-Date.now();if(remaining>0){const timer=setTimeout(update,Math.min(remaining+10,2147483647));return()=>clearTimeout(timer)}},[record]);
  return <span>{stamp.label} · {stamp.checked} · <a href={stamp.checkAgain.href}>Check again ↗</a></span>;
}
