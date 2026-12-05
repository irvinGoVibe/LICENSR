# About

Route: `/about` · Status: hackathon · Meta from `content/site.ts` (`pages[id=about]`). JSON-LD: `Organization` Licensr with `parentOrganization` EvalLens (`https://www.evallens.io/`) and `sameAs` the GitHub repository.

Uppercase meta labels: at most 2 (6 sections), used on `team` only. Founder photos: rounded 12px inside one shared frame from the mark; photos never go into the public repository, so the build uses placeholders until the owner supplies hosted files.

---

## hero

- id: `hero`
- component: `PageHero`
- data: none
- band: field

Copy

- H1: Built by the EvalLens team.
- Lead: Licensr is a new product from the founders of EvalLens. We write it from scratch: no EvalLens code and no EvalLens calibration method, only the team's experience.

---

## why

- id: `why`
- component: `SplitText` with one large stat
- data: `ops.evalLensEvaluations` from `proof.ts`
- band: field

Copy

- H2: Why we build it.
- Stat: over 6,000
- Stat label: AI evaluations run by EvalLens and checked against human experts
- Body: At EvalLens we learned how to check AI judgement against people who answer for it. Agents that act and pay on their own raise the same question for every service they reach: can I trust this agent with access?
- Body: Licensr answers with a certificate that an accountable issuer signs, that names the exact agent version, and that any service can check on Base without asking us.

---

## team

- id: `team`
- component: `PeopleRow` (two people, photo placeholder, name, role, one line)
- data: static copy below
- band: field

Source (not copy): team slide of the pitch deck (`internal/notes/attachments/pitch-v14/deck-en.html`); methodology authorship from `internal/notes/research/agent-spending-methodology.md`. Do not add details about prior companies beyond these lines (NDA).

Copy

- Meta label: FOUNDERS
- H2: The founders.
- People:
  - Yaroslav Volovyi · Co-founder and CEO, EvalLens · Built stablecoin payment infrastructure as co-founder of ItIsPay. Author and issuer of the agent spending methodology.
  - Vladislav Starodubov · Co-founder and CTO, EvalLens · Built infrastructure for AI agents. Leads the Licensr certification service.
- Line under the row: Payments, agent infrastructure and AI evaluation in one team.

---

## evallens

- id: `evallens`
- component: `SplitText` with the "by" + EvalLens logo lockup and three text links
- data: `evalLensLinks` from `proof.ts`
- band: ink

Copy

- H2: Part of EvalLens.
- Body: EvalLens builds AI review workflows around the rules of the people who use them. Licensr shares its team and its standard of evidence, and runs as its own product with its own code.
- Links (external, `rel="nofollow"`):
  - EvalLens company → `https://www.evallens.io/company`
  - EvalLens insights → `https://www.evallens.io/insights`
  - EvalLens trust and security → `https://www.evallens.io/trust`
- Logo: "by" + EvalLens logo → `https://www.evallens.io/` (`aria-label="EvalLens"`), never plain text

---

## ethglobal

- id: `ethglobal`
- component: `SplitText`
- data: `repoLink`, `liveUrls.stand`
- band: field

Copy

- H2: Built at ETHGlobal Agentic Markets.
- Body: Licensr is our entry to ETHGlobal Agentic Markets. We built it on Base, EAS, ENS and x402, and we keep every claim on one page with its status and source.
- CTA secondary: See the proof → `/proof`

---

## contact

- id: `contact`
- component: `ContactBlock`
- data: static copy below
- band: field

Source (not copy): press contact in `BRAND-DECISIONS.md` (05.12 14:25). Coordinator: confirm with the owner that this handle is the public contact for issuers and services too.

Copy

- H2: Talk to us.
- Body: Issuers with a methodology, agent teams and services that want to admit certified agents: write to us on Telegram. Logo files and the brand guide are available on request.
- Contact: Telegram @hellomrv → `https://t.me/hellomrv`

---

## Numbers on this page

| Number in copy | proof.ts id |
|---|---|
| over 6,000 | `evallens-evaluations` |
