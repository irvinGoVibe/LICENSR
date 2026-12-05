/**
 * Licensr website: navigation, page registry, meta, stub copy and glossary.
 * Copy rules: EN, glossary v8 terms, no em or en dashes, display headlines end with a period.
 * Numbers never live here: take them from ./proof.ts.
 */

import { SERVICE_URL, evalLensLinks, repoLink, contacts, certificate } from './proof';

export const SITE = {
  name: 'Licensr',
  descriptor: 'Certification for AI agents',
  promise: 'Check the certificate before granting access.',
  /** One-line essence for meta, social cards, Discord and judges (NOTE-0007). */
  essence:
    "Licensr assesses an AI agent on its stand against an accredited issuer's methodology. The issuer signs the Agent Certificate on Base, where any service can check it.",
  /** Canonical origin. Unknown until the landing Vercel project exists: set it at deploy. */
  url: '' as string,
  locale: 'en',
  parentOrganization: { name: 'EvalLens', url: 'https://www.evallens.io/' },
} as const;

export type PageStatus = 'hackathon' | 'later';

export interface PageStub {
  /** Display headline, ends with a period. */
  h1: string;
  /** One real paragraph. Never "Coming soon". */
  body: string;
  /** Link to the closest live page. */
  cta: { label: string; href: string };
  secondary?: { label: string; href: string; external?: boolean };
}

export interface PageEntry {
  id: string;
  route: string;
  /** <title>, 60 chars max, "Page | Licensr" pattern except home. */
  title: string;
  /** Meta description, 160 chars max. */
  description: string;
  status: PageStatus;
  /** Copy file under content/pages for hackathon pages. */
  copy?: string;
  stub?: PageStub;
  /** Schema.org type for JSON-LD. */
  schemaType: 'WebSite' | 'WebPage' | 'AboutPage' | 'FAQPage' | 'TechArticle' | 'CollectionPage';
}

export const pages: PageEntry[] = [
  {
    id: 'home',
    route: '/',
    title: 'Licensr | Certification for AI agents',
    description:
      "Licensr assesses AI agents against an accredited issuer's methodology. The issuer signs an Agent Certificate on Base that any service can check.",
    status: 'hackathon',
    copy: 'content/pages/home.md',
    schemaType: 'WebSite',
  },
  {
    id: 'how-it-works',
    route: '/how-it-works',
    title: 'How it works | Licensr',
    description:
      'Four roles and one chain of records: Licensr assesses an agent, the accredited issuer signs the Agent Certificate on Base, and any service can check it.',
    status: 'hackathon',
    copy: 'content/pages/how-it-works.md',
    schemaType: 'TechArticle',
  },
  {
    id: 'proof',
    route: '/proof',
    title: 'Proof | Licensr',
    description:
      'Every Licensr claim with its status and a link: EAS schemas and an Agent Certificate on Base mainnet, end-to-end checks, sandbox results.',
    status: 'hackathon',
    copy: 'content/pages/proof.md',
    schemaType: 'CollectionPage',
  },
  {
    id: 'methodology',
    route: '/methodology',
    title: 'Methodology: agent spending | Licensr',
    description:
      'The first Licensr methodology: seven requirements for an AI agent that pays with its own wallet, ten stand situations, and what the certificate does not cover.',
    status: 'hackathon',
    copy: 'content/pages/methodology.md',
    schemaType: 'TechArticle',
  },
  {
    id: 'about',
    route: '/about',
    title: 'About | Licensr',
    description:
      'Licensr is built by the EvalLens founders: payments, agent infrastructure and AI evaluation. Written from scratch, with its own code. Contact: hello@evallens.io.',
    status: 'hackathon',
    copy: 'content/pages/about.md',
    schemaType: 'AboutPage',
  },
  {
    id: 'issuers',
    route: '/issuers',
    title: 'For issuers | Licensr',
    description:
      'Bring a methodology, get accredited for its scope, and sign Agent Certificates with your own key. Services decide which issuers they trust.',
    status: 'later',
    schemaType: 'WebPage',
    stub: {
      h1: 'For issuers.',
      body:
        'You bring a methodology: what a capable agent must do and how to check it. Licensr accredits you for that methodology and scope, then runs the assessment of each agent that applies to you. When an agent passes, you sign its Agent Certificate with your own key and answer for it under your name. You can revoke any certificate you issued. Accreditation and Master Certificate issuance work today on the demo stand; the AI methodology builder is planned.',
      cta: { label: 'See the issuer path', href: '/how-it-works#journey' },
      secondary: { label: 'Read the first methodology', href: '/methodology' },
    },
  },
  {
    id: 'agents',
    route: '/agents',
    title: 'For agent teams | Licensr',
    description:
      'Your agent applies to an issuer, passes an assessment and receives an Agent Certificate bound to its exact version. Services check it before access.',
    status: 'later',
    schemaType: 'WebPage',
    stub: {
      h1: 'For agent teams.',
      body:
        'Your agent applies to an issuer and Licensr assesses its behaviour. After a passed outcome, the issuer signs an Agent Certificate bound to one agent version: the hash of the manifest your team declares, with model snapshot, prompt hash, tools and permissions. The certificate goes to the presentation key your agent holds, and Licensr issues nothing without your EIP-712 consent. Change the manifest and you have a new version that needs a new assessment.',
      cta: { label: 'See what an assessment checks', href: '/methodology' },
      secondary: { label: 'See a real certificate', href: '/proof#certificate' },
    },
  },
  {
    id: 'acceptors',
    route: '/acceptors',
    title: 'For services | Licensr',
    description:
      'Check an agent certificate before granting access. Verification is free for services. Choose which issuers you trust.',
    status: 'later',
    schemaType: 'WebPage',
    stub: {
      h1: 'For services.',
      body:
        "Your service decides which issuers and methodologies it trusts, then checks an agent's certificate before granting access. Verification is free for acceptors. Today you can check any certificate by its UID through a public endpoint that walks the chain: the trusted signers, the linked accreditation and its scope, the Master Certificate, expiry, revocation, and the hash of the published manifest. Signed presentation with each request, a drop-in SDK and a check before the x402 invoice are planned.",
      cta: { label: 'See what the check covers', href: '/how-it-works#check' },
      secondary: { label: 'Open the verify page', href: `${SERVICE_URL}/verify`, external: true },
    },
  },
  {
    id: 'pricing',
    route: '/pricing',
    title: 'Pricing | Licensr',
    description:
      'Services verify certificates for free. The model for agent teams and issuers is proposed, and payment terms are not decided yet.',
    status: 'later',
    schemaType: 'WebPage',
    stub: {
      h1: 'Pricing.',
      body:
        'Services that check certificates pay nothing. The proposed model: agent teams pay for the assessment, and issuers earn a fee for each certificate they sign. For ready methodologies offered at scale, the issuer who wrote the methodology signs each certificate and Licensr runs the assessment; Licensr never acts as the issuer. Payment terms are not decided yet, so this page lists no prices.',
      cta: { label: 'See who signs what', href: '/how-it-works#roles' },
    },
  },
  {
    id: 'insights',
    route: '/insights',
    title: 'Insights | Licensr',
    description:
      'Research behind Licensr: how AI agents behave with a wallet, where agent certification matters, and what our own sandbox measured.',
    status: 'later',
    schemaType: 'CollectionPage',
    stub: {
      h1: 'Insights.',
      body:
        'We publish what we learn while building Licensr: how AI agents behave when they hold a wallet, which incidents a behavioural assessment would catch and which it would miss, and where a certificate pays off for the service that admits the agent. The first piece is our own data: CLI agents facing payment traps in a local x402 sandbox. Its results and limits are on the Proof page now.',
      cta: { label: 'See the sandbox results', href: '/proof#sandbox' },
      secondary: { label: 'EvalLens insights', href: 'https://www.evallens.io/insights', external: true },
    },
  },
  {
    id: 'docs',
    route: '/docs',
    title: 'Docs | Licensr',
    description:
      'The Licensr certification API: three EAS records on Base, public verification by UID and published agent manifests.',
    status: 'later',
    schemaType: 'TechArticle',
    stub: {
      h1: 'Docs.',
      body:
        'The certification service writes three EAS record types on Base: Issuer Accreditation, Master Certificate and Agent Certificate. Two useful public endpoints: GET /certificates/{uid}/verify returns the status of the chain, and GET /manifests/{codeDigest} returns the published agent manifest. GET /holders/{address}/certificates lists the certificates of a presentation key. EAS holds the certificate records; Vercel Blob stores manifests and publication state. Until the public docs go up, the service README in the repository describes every route.',
      cta: { label: 'See schemas and endpoints', href: '/proof#contracts' },
      // /proof#contracts lists the schemas and the three public endpoints (content/pages/proof.md).
      secondary: { label: repoLink.label, href: repoLink.href, external: true },
    },
  },
  {
    id: 'trust',
    route: '/trust',
    title: 'Trust | Licensr',
    description:
      'How Licensr handles keys, records and limits: certificate records on EAS, manifests in Vercel Blob, and a clear list of what a certificate does not cover.',
    status: 'later',
    schemaType: 'WebPage',
    stub: {
      h1: 'Trust.',
      body:
        'Every accreditation, Master Certificate and Agent Certificate lives as an EAS record on Base, and anyone can check it without asking us. Vercel Blob stores the published manifests and the publication state. Issuers sign with their own keys; the current demo uses a demo issuer key and says so on every record it shows. A certificate covers behaviour under tested conditions only: it does not insure money and does not replace wallet limits.',
      cta: { label: 'Read what a certificate does not cover', href: '/methodology#limits' },
      secondary: { label: 'EvalLens trust and security', href: 'https://www.evallens.io/trust', external: true },
    },
  },
  {
    id: 'brand',
    route: '/brand',
    title: 'Brand | Licensr',
    description: 'Licensr logo, badges and colours. Badges always link to the certificate they refer to.',
    status: 'later',
    schemaType: 'WebPage',
    stub: {
      h1: 'Brand.',
      body:
        'Licensr uses two badges. Agents show "Certified on Licensr": the certificate was issued on the platform and signed by its issuer. Issuers show "Accredited by Licensr". Each badge links to the verification of the record it refers to or shows its ID, so a badge without a record means nothing. Logo files and the brand guide are available on request at hello@evallens.io.',
      cta: { label: 'Contact the team', href: '/about#contact' },
      secondary: { label: 'Email hello@evallens.io', href: 'mailto:hello@evallens.io', external: true },
    },
  },
  {
    id: 'faq',
    route: '/faq',
    title: 'FAQ | Licensr',
    description:
      'Short answers about Licensr: the certificate format, why issuers take part, how issuers are vetted, why Base mainnet, and what a certificate does not cover.',
    status: 'later',
    schemaType: 'FAQPage',
    stub: {
      h1: 'Questions.',
      body:
        'The questions we hear most from mentors, judges and services: is there a standard certificate format, why would an expert become an issuer, how do you know an issuer is an expert, why Base mainnet, and what a certificate does not cover. The first three answers are on the home page today, and the limits of a certificate are on the methodology page.',
      cta: { label: 'Read the answers', href: '/#questions' },
      secondary: { label: 'What a certificate does not cover', href: '/methodology#limits' },
    },
  },
];

export const pageById = (id: string) => pages.find((p) => p.id === id);

/* ------------------------------------------------------------------ */
/* Navigation                                                         */
/* ------------------------------------------------------------------ */

export interface NavLink {
  /** Use while /proof#certificate is not wired to content: the live public check of the real UID. */
  fallbackHref?: string;
  label: string;
  href: string;
  external?: boolean;
  rel?: string;
}

export const primaryNav: NavLink[] = [
  { label: 'How it works', href: '/how-it-works' },
  { label: 'Methodology', href: '/methodology' },
  { label: 'Proof', href: '/proof' },
  { label: 'About', href: '/about' },
  { label: 'Verify', href: `${SERVICE_URL}/verify`, external: true },
];

/** Header primary button. */
export const headerCta: NavLink = {
  label: 'See the certificate',
  href: '/proof#certificate',
  // Integration rule (R2 finding 13): until /proof renders the real certificate with id="certificate",
  // point the button at the public check of the real UID instead.
  fallbackHref: certificate.links.eas,
};

/* ------------------------------------------------------------------ */
/* Contacts (owner decision 05.12.2026: every contact is the EvalLens contact) */
/* ------------------------------------------------------------------ */

/** Shown in the footer on every page, on About and in every contact CTA. Values from proof.ts `contacts`. */
export const contactLinks: NavLink[] = [
  { label: contacts.email.value, href: contacts.email.href, external: true },
  { label: contacts.call.label, href: contacts.call.href, external: true },
  { label: 'EvalLens company', href: contacts.company.href, external: true, rel: 'nofollow' },
];

export interface FooterGroup {
  title: string;
  links: NavLink[];
}

export const footerNav: FooterGroup[] = [
  {
    title: 'Product',
    links: [
      { label: 'How it works', href: '/how-it-works' },
      { label: 'Methodology', href: '/methodology' },
      { label: 'Proof', href: '/proof' },
      { label: 'Verify a certificate', href: `${SERVICE_URL}/verify`, external: true },
      { label: 'Docs', href: '/docs' },
    ],
  },
  {
    title: 'Roles',
    links: [
      { label: 'For issuers', href: '/issuers' },
      { label: 'For agent teams', href: '/agents' },
      { label: 'For services', href: '/acceptors' },
      { label: 'Pricing', href: '/pricing' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Insights', href: '/insights' },
      { label: 'Trust', href: '/trust' },
      { label: 'Brand', href: '/brand' },
      { label: 'FAQ', href: '/faq' },
      { label: repoLink.label, href: repoLink.href, external: true },
    ],
  },
  {
    title: 'Contact',
    links: contactLinks,
  },
  {
    title: 'EvalLens',
    links: evalLensLinks
      .filter((l) => l.id !== 'evallens-home')
      .map((l) => ({ label: l.label.replace('EvalLens ', ''), href: l.href, external: true, rel: l.rel })),
  },
];

/**
 * Footer endorsement (owner decision 05.12.2026): text "Powered by" followed by the EvalLens logo file,
 * linked to https://www.evallens.io/ with rel="nofollow" and aria-label "EvalLens".
 * The header keeps the "by EvalLens" lockup (headerLockup).
 */
export const footerEndorsement = {
  prefix: 'Powered by',
  href: 'https://www.evallens.io/',
  rel: 'nofollow',
  ariaLabel: 'EvalLens',
  logo: {
    light: 'logobook/files/endorsement/evallens-logo-light.svg',
    dark: 'logobook/files/endorsement/evallens-logo-dark.svg',
  },
};

/** Header: Licensr logo with the "by EvalLens" lockup. */
export const headerLockup = {
  href: '/',
  logo: {
    light: 'logobook/files/endorsement/licensr-by-evallens-color-light-rgb.svg',
    dark: 'logobook/files/endorsement/licensr-by-evallens-color-dark-rgb.svg',
  },
};

export const footerNote =
  'Records shown on this site live on Base mainnet. Demo records use a demo issuer key and a synthetic manifest, and say so.';

/* ------------------------------------------------------------------ */
/* Roles and glossary (glossary v8)                                   */
/* ------------------------------------------------------------------ */

export interface Role {
  n: 1 | 2 | 3 | 4;
  term: 'Accreditor' | 'Issuer' | 'Certificant' | 'Acceptor';
  who: string;
  does: string;
  /** Edge label to the next role in the RolesDiagram. */
  edge?: string;
}

export const roles: Role[] = [
  { n: 1, term: 'Accreditor', who: 'Licensr', does: 'Accredits an issuer for a methodology and scope, runs the assessment, keeps the evidence and can revoke the accreditation.', edge: 'accredits' },
  { n: 2, term: 'Issuer', who: 'An expert or organisation', does: 'Brings the methodology, approves each assessment version and signs Agent Certificates with its own key.', edge: 'certifies' },
  { n: 3, term: 'Certificant', who: 'The AI agent', does: 'Applies to an issuer, passes the assessment and holds the certificate on its presentation key. Signed presentation with each request is planned.', edge: 'is checked by' },
  { n: 4, term: 'Acceptor', who: 'A service', does: 'Chooses which issuers it trusts, checks the certificate and decides what access it opens. Pays nothing.' },
];

export interface GlossaryTerm {
  term: string;
  definition: string;
}

export const glossary: GlossaryTerm[] = [
  { term: 'Accreditor', definition: 'Licensr. Confirms that an issuer may issue certificates in an agreed methodology and scope.' },
  { term: 'Issuer', definition: 'The expert who brings a methodology and signs Agent Certificates after a passed assessment.' },
  { term: 'Certificant', definition: 'The agent, from the moment it applies and at every stage after: applied, under assessment, certified.' },
  { term: 'Acceptor', definition: 'The service that checks a certificate and decides what access it grants.' },
  { term: 'Methodology', definition: 'What the issuer brings: requirements, criteria, how to judge them, examples and edge cases.' },
  { term: 'Assessment', definition: 'The executable, versioned form of a methodology: the checks an agent goes through and the conditions to pass.' },
  { term: 'Outcome', definition: 'The result of one assessment: passed, failed or insufficient_evidence.' },
  { term: 'Master Certificate', definition: 'The record an issuer signs after accreditation. It fixes the assessment version and its criteria.' },
  { term: 'Agent Certificate', definition: 'The record an issuer signs when a specific agent version passes. It points to the Master Certificate.' },
  { term: 'Agent version', definition: 'The hash of the agent manifest: model snapshot, prompt hash, tools, knowledge, permissions. Any change gives a new version.' },
  { term: 'Presentation key', definition: 'The key the agent holds. The certificate is issued to it. Signing each request with it (RFC 9421) is planned.' },
  { term: 'AI assessor', definition: 'An AI assessor calibrated on the expert: a model inside Licensr that will judge criteria that need reasoning. Planned.' },
];
