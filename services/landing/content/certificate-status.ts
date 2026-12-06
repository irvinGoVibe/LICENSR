/** Public, client-safe status calculations. No source data belongs in this module. */
export type CertificateStatus = "valid" | "revoked" | "expired";
export interface StatusInput {status:CertificateStatus;expiresAt:string;revokedAt?:number}
export interface PublicPlateField {key:string;label:string;value:string;display?:string;mono?:boolean;copy?:boolean}
export interface PublicCertificate extends StatusInput {uid:string;assessmentVersion:string;checkedAt:string;checkedLabel:string;checkedDisplay:string;checkAgainUrl:string;plate:PublicPlateField[];publicUrl:string;note:string;statusTag:string}
export interface PublicRegistryRow {id:string;record:string;uid:string;subject:string;signedBy:string;status:CertificateStatus;expires:string;sample:boolean;statusTag:string;publicUrl?:string;revokedAt?:number;checkedAt?:string}
export interface PublicAssessmentLog {title:string;caption:string;journalSha256:string;steps:{time:string;step:string;result:string}[]}
export function truncateHex(value:string,head=4,tail=4):string {if(!value.startsWith("0x")||value.length<=2+head+tail+1)return value;return `0x${value.slice(2,2+head)}…${value.slice(-tail)}`}
export function statusAt(rec:StatusInput,now:Date=new Date()):CertificateStatus {if(rec.status==="revoked"||(rec.revokedAt??0)>0)return "revoked";const exp=Date.parse(rec.expiresAt);if(!Number.isNaN(exp)&&now.getTime()>=exp)return "expired";return rec.status}
export function certificateStatusAt(cert:StatusInput,now:Date=new Date()):CertificateStatus{return statusAt(cert,now)}
export function certificateStampAt(cert:PublicCertificate,now:Date=new Date()){const status=statusAt(cert,now);const expiresDisplay=cert.plate.find(f=>f.key==="expires")?.display??cert.expiresAt;return {status,label:status==="valid"?cert.checkedLabel:status==="expired"?"Expired":"Revoked",checked:`Checked ${cert.checkedDisplay}`,expiry:`${status==="expired"?"Expired":"Expires"} ${expiresDisplay}`,checkAgain:{label:"Check again",href:cert.checkAgainUrl}}}
/** Human UTC date for public copy, e.g. "05 Dec 2026, 13:18 UTC". Returns the input unchanged if it is not a date. */
export function formatUtc(iso:string):string {const t=Date.parse(iso);if(Number.isNaN(t))return iso;return new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(t))+" UTC"}
export function registryStatusAt(row:PublicRegistryRow,now:Date=new Date()):CertificateStatus {return row.sample?row.status:statusAt({status:row.status,expiresAt:row.expires,revokedAt:row.revokedAt},now)}
export function registryStatusLabel(row:PublicRegistryRow,now:Date=new Date()):string {const st=registryStatusAt(row,now);return st==="valid"?"Valid when checked":st==="expired"?"Expired":"Revoked"}
