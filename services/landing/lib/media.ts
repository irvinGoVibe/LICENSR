// Site videos, images (PNG, JPG, WebP) and fonts live in the public Vercel Blob store licensr-site-media, not in Git
// (binaries never go to the repo). Images and fonts keep their old public/ paths under the site/ prefix; lib/site-media.json
// lists them with sizes. CSS cannot import this constant, so stylesheets use the same base as an absolute URL.
export const MEDIA_BASE = "https://lvytuacwtmknqaov.public.blob.vercel-storage.com";
