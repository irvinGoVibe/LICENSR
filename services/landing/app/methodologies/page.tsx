"use client";
import {useEffect, useState} from "react";
import "./catalog.css";

type Methodology = {id:string; name:string; template:"x402"|"bloxchain"; summary:string; priceMicros:number; issuer:{address:string;name:string|null}; rules:{id:string;title:string}[]; status:"in_review"|"accredited"; accreditationUid:string|null; publishedAt:string};
const api = process.env.NEXT_PUBLIC_LICENSR_API || "https://licensr-149-28-149-116.sslip.io";
function formatPrice(micros:number){
 const whole=Math.floor(micros / 1_000_000);
 const cents=Math.floor((micros % 1_000_000) / 10_000);
 return `${whole}.${String(cents).padStart(2,"0")}`;
}
export default function Methodologies(){
 const [items,setItems]=useState<Methodology[]|null>(null);
 const [error,setError]=useState(false);
 const [hash,setHash]=useState("");
 useEffect(()=>{
  const controller=new AbortController();
  async function load(){
   try {
    const response=await fetch(`${api.replace(/\/$/,"")}/public/methodologies`,{signal:controller.signal,cache:"no-store"});
    if(!response.ok) throw new Error("Request failed");
    const data=await response.json();
    if(!Array.isArray(data.items)) throw new Error("Invalid response");
    if(!controller.signal.aborted) setItems(data.items);
   } catch {
    if(!controller.signal.aborted) setError(true);
   }
  }
  void load();
  return ()=>controller.abort();
 },[]);
 useEffect(()=>{
  function updateHash(){
   try { setHash(decodeURIComponent(window.location.hash.slice(1))); }
   catch { setHash(""); }
  }
  updateHash();
  window.addEventListener("hashchange",updateHash);
  return ()=>window.removeEventListener("hashchange",updateHash);
 },[]);
 useEffect(()=>{if(items && hash) document.getElementById(hash)?.scrollIntoView()},[items,hash]);
 return <section className="catalog"><h1>Methodologies<span>.</span></h1><p className="catalog-intro">Explore published methodologies for agent assessment.</p>
 {error?<p role="alert">Could not load methodologies. Please try again later.</p>:items===null?<p role="status">Loading methodologies...</p>:items.length===0?<div><p>No published methodologies yet.</p><p>Issuers can publish a methodology through the Studio.</p></div>:<div className="catalog-grid">{items.map(item=><article className={`catalog-card${hash === item.id ? " catalog-card--target" : ""}`} id={item.id} key={item.id}>
 <div className="catalog-meta"><span>{item.template === "x402" ? "x402" : "Bloxchain: payments through SpendGuard"}</span><span>{item.status === "accredited" ? "Accredited" : "In accreditation"}</span></div>
 <h2>{item.name}</h2><p>Issuer: {item.issuer.name || `${item.issuer.address.slice(0,6)}…${item.issuer.address.slice(-4)}`}</p><p>{item.summary}</p>
 <p className="catalog-price">{formatPrice(item.priceMicros)} USDC <small>per agent assessment</small></p>
 <h3>Rules</h3><ul>{item.rules.map(rule=><li key={rule.id}>{rule.id}: {rule.title}</li>)}</ul>
 <p>Published <time dateTime={item.publishedAt}>{new Date(item.publishedAt).toLocaleDateString("en",{year:"numeric",month:"long",day:"numeric"})}</time></p>
 {item.status === "accredited" && item.accreditationUid && <a href={`https://base.easscan.org/attestation/view/${encodeURIComponent(item.accreditationUid)}`} target="_blank" rel="noopener noreferrer">View accreditation on EAS ↗</a>}
 </article>)}</div>}</section>
}
