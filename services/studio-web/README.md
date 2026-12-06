# Licensr issuer Studio

Web Studio for the issuer: wallet sign-in, issuer application, methodologies with documents and revisions, proposals with confirmation, stand runs, package submission, Master Certificate issuance (EIP-712 in the issuer wallet) and MCP connector setup for AI assistants. It talks to the issuer workspace API (`services/issuer-workspace`, branch `irvinGoVibe/iw-integration`) on the same origin.

Run `npm install`, then `npm run build && npx next start -p 3217`. Everything outside `/studio` is proxied to `API_ORIGIN` (default `http://127.0.0.1:3300`). Static build for the server: `STATIC_EXPORT=1 npx next build` writes `out/`, served under `/studio`; `/studio/projects*` must be routed to the API before the static files. `/studio/demo` is the mock Studio used in the pitch.

Details, Caddy config and remaining mocks: `SCOPE.md`.
