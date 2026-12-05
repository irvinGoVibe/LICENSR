import type {SandboxMatrix} from "@/content/proof";
import {SandboxResultsView,type SandboxGroup} from "./SandboxResultsView";
// Server wrapper: passes only the displayed fields to the client view (proof.ts is server-only; sources and notes stay here).
// texts: optional one-line description per test, in the same order as tests.
// W15c (owner): "Use case N" titles; no per-card caption or demo chip (the section label and note carry the demo status once);
// a row note becomes a footnote marker on the guarded value so the rows of both cards stay on the same lines.
export function SandboxResults({tests,texts}:{tests:SandboxMatrix[];texts?:string[]}){
 const groups:SandboxGroup[]=tests.map((test,ti)=>({id:test.id,title:test.title.replace(/^Test (\d+):/,"Use case $1:"),text:texts?.[ti]??"",
  rows:test.rows.map(row=>({agent:row.agent,without:[row.withoutGuard.passed,row.withoutGuard.of],with:[row.withGuard.passed,row.withGuard.of],note:row.note?`${row.agent} with the guard ran ${row.note}.`:undefined}))}));
 return <SandboxResultsView groups={groups}/>;
}
