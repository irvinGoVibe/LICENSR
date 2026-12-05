import type {AssessmentLog} from "@/content/proof";
import {Terminal} from "./index";
import {publicLog} from "@/content/public-copy";
// Journal excerpt for /methodology: the shared terminal block (time / step / result). Same data and motion hook as AssessmentLog.
export function MethodologyLog({log,limit}:{log:Pick<AssessmentLog,"title"|"caption"|"steps">;limit?:number}){
 log=publicLog(log);
 return <div className="terminal-log methodology-log">
  <h3>{log.title}</h3>
  {log.caption&&<p className="methodology-log-caption">{log.caption}</p>}
  <Terminal><ol className="assessment terminal-rows" data-motion="assessment-log">{log.steps.slice(0,limit).map((x,i)=><li key={i} className={x.time?"":"is-outcome"}><span className="data">{x.time||"Outcome"}</span><span>{x.step}</span><span>{x.result}</span></li>)}</ol></Terminal>
 </div>;
}
