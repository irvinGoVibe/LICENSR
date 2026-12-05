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
- data: `founders` from `proof.ts` (name, role, line). Do not add details about prior companies beyond these lines (NDA).
- band: field

Copy

- Meta label: FOUNDERS
- H2: The founders.
- People (from `founders`):
  - Yaroslav Volovyi · Co-founder and CEO, EvalLens · Built stablecoin payment infrastructure as co-founder of ItIsPay. Author and issuer of the agent spending methodology.
  - Vladislav Starodubov · Co-founder and CTO, EvalLens · Built infrastructure for AI agents.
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
- component: `ContactBlock` (three actions; the same three links appear in the footer on every page)
- data: `contacts` from `proof.ts`, `contactLinks` from `site.ts`. Owner decision 05.12.2026: every contact on the site is the EvalLens contact.
- band: field

Copy

- H2: Talk to us.
- Body: Issuers with a methodology, agent teams and services that want to admit certified agents: write to us or book a call. Logo files and the brand guide are available on request.
- Actions:
  - Email hello@evallens.io → `mailto:hello@evallens.io`
  - Book a 30-min call → `https://calendly.com/evallens/30min` (external)
  - EvalLens company page → `https://www.evallens.io/company` (external, `rel="nofollow"`)

---

## Numbers on this page

| Number in copy | proof.ts id |
|---|---|
| over 6,000 | `evallens-evaluations` |
| 30-min (call length) | `contact-call` |
