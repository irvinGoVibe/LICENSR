import type {AssessmentLog} from "@/content/proof";
// Journal excerpt for /methodology: aligned time / step / result columns. Same data and motion hook as AssessmentLog.
export function MethodologyLog({log,limit}:{log:Pick<AssessmentLog,"title"|"caption"|"steps">;limit?:number}){
 return <div className="methodology-log">
  <h3>{log.title}</h3>
  <p className="methodology-log-caption">{log.caption}</p>
  <div className="methodology-log-head" aria-hidden="true"><span>Time</span><span>Step</span><span>Result</span></div>
  <ol className="assessment methodology-log-rows" data-motion="assessment-log">{log.steps.slice(0,limit).map((x,i)=><li key={i}><span className="data">{x.time||"Outcome"}</span><span>{x.step}</span><span>{x.result}</span></li>)}</ol>
 </div>;
}
