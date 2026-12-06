import {pageById,SITE} from "@/content/site";
export const siteOrigin=process.env.NEXT_PUBLIC_SITE_URL||SITE.url||(process.env.VERCEL_PROJECT_PRODUCTION_URL?`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`:undefined);
export function pageMetadata(id:string){const page=pageById(id)!;return {title:page.title,description:page.description,...(siteOrigin?{alternates:{canonical:new URL(page.route,siteOrigin).toString()}}:{})}}
