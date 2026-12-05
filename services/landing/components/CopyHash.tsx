"use client";
import {useState} from "react";
export function CopyHash({value}:{value:string}){const [copied,setCopied]=useState(false);return <button className="copy" onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied(true)}catch{setCopied(false)}}} aria-label={`Copy ${value}`}>{copied?"Copied":"Copy"}</button>}
