# Licensr issuer Studio

Studio opens the issuer’s workflow cabinet after wallet sign-in. Workflows shows x402 Spending Check and SpendGuard on Bloxchain. Agent Inbox receives applications for an issued Master Certificate. Certificates links issuer projects and revisions to Master and Agent Certificates. Existing projects open in the methodology editor. Explore workflows opens the built-in rules and recorded control results without a wallet.

Run `npm install`, then `npm run build && npx next start -p 3217`. Everything outside `/studio` is proxied to `API_ORIGIN` (default `http://127.0.0.1:3300`). Static build for the server: `STATIC_EXPORT=1 npx next build` writes `out/`, served under `/studio`; `/studio/projects*` must be routed to the API before the static files. `/studio/demo` is the mock Studio used in the pitch.

Details, Caddy config and remaining mocks: `SCOPE.md`.
