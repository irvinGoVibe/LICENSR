# Brand kit QA

- `npm run typecheck`: passed. `npm run build`: passed, with existing metadataBase warning.
- `npm run start -- -p 3429`: production server started; `node qa/brand/cdp.mjs` opened `/brand`, `/brand-kit/logobook/index.html`, and `/brand-kit/brandbook/index.html` at 1440 and 390. Headings rendered, no failed loaded images and no HTTP errors. Screenshots are gitignored locally because their combined size exceeds 1 MB.
- `python3 qa/brand/audit.py`: 217 local asset and link requests, 0 errors; statuses in `asset-status.txt`.
- `rg -ni 'href=["\x27][^"\x27]*(internal|LICENSR/|pitch/|README|pitch\.evallens)' public/brand-kit/brandbook/index.html`: no matches.
- Brand kit: 12,371,079 bytes. The approved SVG favicon is included; proposed raster favicon files, app icons, archives, masters, team README and the Russian brandbook were omitted. The owner-approved EvalLens endorsement is included.
- Static kit directories do not resolve as indexes in Next; links use the explicit `index.html` paths as directed by the coordinator. Navigation changes outside this task were not made.
