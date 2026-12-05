# Licensr website: sitemap

Source of routes, titles and meta: `content/site.ts` (`pages`). This file explains purpose and links. Status: hackathon = full page for the 06.12.2026 submission; later = stub route now (real paragraph and a link to the closest live page), full page after the hackathon.

## Route tree

```
/                         Home                       hackathon
├── /how-it-works         How it works               hackathon
├── /proof                Proof (judges page)        hackathon
├── /methodology          Methodology: agent spending hackathon
├── /about                About                      hackathon
├── /issuers              For issuers                later (stub)
├── /agents               For agent teams            later (stub)
├── /acceptors            For services               later (stub)
├── /pricing              Pricing                    later (stub)
├── /insights             Insights                   later (stub)
├── /docs                 Docs                       later (stub)
├── /trust                Trust                      later (stub)
├── /brand                Brand                      later (stub)
└── /faq                  FAQ                        later (stub)

External (live service, not part of this app):
  https://licensr-certification.vercel.app/verify                      Verify (primary nav)
  https://licensr-certification.vercel.app/stand                       Demo stand (guided, token)
  https://licensr-certification.vercel.app/certificates/{uid}/verify   JSON check by UID
  https://licensr-certification.vercel.app/manifests/{codeDigest}      Published manifest
  https://base.easscan.org/attestation/view/{uid}                      EAS Explorer
```

## Purpose of each route

| Route | Purpose | Primary reader | Main action |
|---|---|---|---|
| `/` | Say what Licensr is in two sentences, show the four roles, the live certificate and the sandbox evidence, answer the first three questions | Everyone, judges first | See the live certificate |
| `/how-it-works` | Explain roles, the six-step path, the three records, agent version binding, what the check covers, the planned check before payment, the demo, the glossary | Judges, technical readers, issuers | See a real certificate; open the demo |
| `/proof` | Every claim with status and source: certificate, chain, contracts, e2e, sandbox, assessment log, planned list, code | Judges, services | Verify on EAS Explorer |
| `/methodology` | The first methodology: scope, seven requirements, how the stand checks, ten situations, what runs today, limits | Issuers, agent teams | Bring your own methodology |
| `/about` | Team, EvalLens relation, hackathon context, EvalLens contacts (email, 30-min call, company page) | Judges, press, issuers | Talk to us |
| `/issuers` | Issuer value and duties | Experts | See the issuer path |
| `/agents` | What a certificate means for an agent team | Agent builders | See what an assessment checks |
| `/acceptors` | Free checking, what the check covers | Services | See contracts and endpoints |
| `/pricing` | Free for services; proposed model, payment terms not decided; who signs in mass tiers | All | See who signs what |
| `/insights` | Research index; first piece is our sandbox data | All | See the sandbox results |
| `/docs` | API overview until public docs exist | Developers | See schemas and endpoints |
| `/trust` | Keys, where records and manifests live, limits of a certificate | Services, judges | Read the limits |
| `/brand` | Badges and logo rules | Press, issuers | Contact the team |
| `/faq` | Common questions | All | Read the answers |

## Navigation

- Header (all pages): Licensr logo + "by EvalLens" lockup · How it works · Methodology · Proof · About · Verify (external) · button "See the certificate" → `/proof#certificate`. Theme toggle.
- Footer groups: Product (How it works, Methodology, Proof, Verify a certificate, Docs) · Roles (For issuers, For agent teams, For services, Pricing) · Company (About, Insights, Trust, Brand, FAQ, Source on GitHub) · EvalLens (company, insights, trust and security). Contact group on every page: hello@evallens.io, Book a 30-min call, EvalLens company page. Endorsement "Powered by" + EvalLens logo file → `https://www.evallens.io/` (`rel="nofollow"`, `aria-label="EvalLens"`). Footer note about demo records.

## Internal cross-link map

Anchors are section ids from `content/pages/*.md`.

| From | To | Link label |
|---|---|---|
| `/#hero` | `/proof#certificate` (integration: until `/proof` renders `id="certificate"` with the real UID, use `headerCta.fallbackHref`) | See the live certificate |
| `/#hero` | `/how-it-works` | How it works |
| `/#roles` | `/how-it-works#glossary` | All terms |
| `/#sandbox` | `/proof#sandbox` | Full results and limits |
| `/#live` | `/proof` | Every claim with its source |
| `/#log` | `/methodology` | Read the methodology |
| `/#audiences` | `/issuers`, `/agents`, `/acceptors`, `/proof` | row links |
| `/how-it-works#hero` | `/proof#certificate` | See a real certificate |
| `/how-it-works#glossary` | `/methodology` | Read the first methodology |
| `/methodology#hero` | `/proof#sandbox` | See the sandbox results |
| `/methodology#stand` | `/proof#log` | See a journal line by line |
| `/methodology#today` | `/proof#sandbox` | Sandbox results |
| `/methodology#cta` | `/issuers`, `/how-it-works` | For issuers · How it works |
| `/about#ethglobal` | `/proof` | See the proof |
| `/issuers` | `/how-it-works#journey`, `/methodology` | stub links |
| `/agents` | `/methodology`, `/proof#certificate` | stub links |
| `/acceptors` | `/how-it-works#check`, external verify page | stub links |
| `/pricing` | `/how-it-works#roles` | See who signs what |
| `/insights` | `/proof#sandbox`, EvalLens insights | stub links |
| `/docs` | `/proof#contracts`, GitHub | stub links |
| `/trust` | `/methodology#limits`, EvalLens trust | stub links |
| `/brand` | `/about#contact` | Contact the team |
| `/faq` | `/#questions`, `/methodology#limits` | stub links |

Every page is reachable from the header or footer. Every stub links to a hackathon page, so no route is a dead end.

## EvalLens cross-links

| Where | Link | Notes |
|---|---|---|
| Header, all pages | "by EvalLens" lockup (part of the logo) | `logobook/files/endorsement/licensr-by-evallens-color-{light,dark}-rgb.svg` |
| Footer endorsement | `https://www.evallens.io/` | "Powered by" + EvalLens logo file (`logobook/files/endorsement/evallens-logo-{light,dark}.svg`), `rel="nofollow"`, `aria-label="EvalLens"` |
| Footer contact group, `/about#contact`, every contact CTA | `mailto:hello@evallens.io`, `https://calendly.com/evallens/30min`, `https://www.evallens.io/company` | owner decision 05.12.2026, values in `proof.ts` `contacts` |
| Footer group EvalLens | `https://www.evallens.io/company`, `/insights`, `/trust` | `rel="nofollow"` |
| `/about#evallens` | company, insights, trust | text links |
| `/insights` stub | `https://www.evallens.io/insights` | secondary link |
| `/trust` stub | `https://www.evallens.io/trust` | secondary link, never move EvalLens promises onto Licensr |
| JSON-LD on `/about` and `/` | `parentOrganization`: EvalLens, `url` `https://www.evallens.io/` | `sameAs`: GitHub repository |

Never link `pitch.evallens.io/dev/brandbook`.

## Schema and SEO notes

- `/`: `WebSite` + `Organization` (Licensr, `parentOrganization` EvalLens). Title "Licensr | Certification for AI agents".
- `/how-it-works`, `/methodology`, `/docs`: `TechArticle` with `dateModified`.
- `/proof`, `/insights`: `CollectionPage`.
- `/about`: `AboutPage` + `Person` for both founders (name, jobTitle, worksFor EvalLens), no photos in the public repo.
- `/faq` (later): `FAQPage` built from the same question objects as `/#questions`.
- One H1 per page. Meta descriptions are in `site.ts`, all under 160 characters.
- For AI answer engines: use `SITE.essence` verbatim in the home hero body and in `Organization.description`. The home meta description in `site.ts` is a shorter variant of the same sentence (same roles and claims). Integration requirement: render both from `site.ts`, never retype them.
- Integration requirement (not built yet): `sitemap.xml` should list all 14 routes once the origin is set; stub routes get `priority` 0.3 until they are full pages. At de319a4, `app/sitemap.ts` only emits `url` entries when the origin is set.
