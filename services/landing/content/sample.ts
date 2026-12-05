export type SampleItem = {id:string;label:string;value:string;display?:string;status:"demo";source:string;note?:string};
export const sample: SampleItem[] = [
{id:"certificant",label:"Certificant",value:"Sample agent",status:"demo",source:"Sample"},
{id:"issuer",label:"Issuer",value:"Sample issuer",status:"demo",source:"Sample"},
{id:"methodology",label:"Methodology",value:"Sample methodology",status:"demo",source:"Sample"},
{id:"outcome",label:"Outcome",value:"passed",status:"demo",source:"Sample"},
{id:"issued",label:"Issued",value:"Sample date",status:"demo",source:"Sample"},
{id:"uid",label:"EAS UID",value:"Sample hash",status:"demo",source:"Sample"},
{id:"chain",label:"Chain",value:"Sample chain",status:"demo",source:"Sample"}];
export const steps=[{title:"Methodology",description:"Define the criteria for an assessment."},{title:"Assessment",description:"An AI assessor evaluates the evidence."},{title:"Certificate",description:"The issuer signs an agent certificate."},{title:"Access decision",description:"The acceptor decides whether to grant access."}];
