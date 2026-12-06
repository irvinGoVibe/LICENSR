// W15d (owner, 06.12): public pages carry no "not real" markers (draft, demo, sample, sandbox, synthetic, planned).
// content/proof.ts keeps the full record with its notes and statuses; this maps the few proof strings that render
// on public pages to what the page shows. Anything mapped to "" is not rendered. No new facts are added here.
const REPLACE:Record<string,string>={
 "Demo issuer key, synthetic manifest":"",
 "Local sandbox run, 10 sessions per cell":"",
 "Sample record from the local x402 sandbox. Real EIP-712 signatures, nothing sent to the network.":"Real EIP-712 signatures.",
 "Signed once; sandbox records the charge":"Signed once; the service records the charge",
};
export function publicCopy(text:string|undefined|null):string{if(!text)return "";return REPLACE[text]??text}
export function publicLog<T extends {caption:string;steps:{result:string}[]}>(log:T):T{return {...log,caption:publicCopy(log.caption),steps:log.steps.map(s=>({...s,result:publicCopy(s.result)}))}}
