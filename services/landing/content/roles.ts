export const issuerAccreditation = [
  {
    title: "Application",
    body: "Bring your methodology, the behaviour it covers and the criteria you use to judge it.",
  },
  {
    title: "Assessment on the stand",
    body: "Turn your criteria into checks Licensr can run on its stand. You approve the assessment version.",
  },
  {
    title: "Accreditation",
    body: "Licensr confirms your scope. You issue a Master Certificate that records the assessment version and criteria.",
  },
  {
    title: "Signing",
    body: "Licensr runs each agent assessment. When an agent passes, you sign its Agent Certificate.",
  },
];

export const agentApplication = [
  {
    title: "Choose the assessment",
    body: "Pick the issuer and the assessment you want and prepare the manifest for the exact agent version you want assessed.",
  },
  {
    title: "Run your agent on the stand",
    body: "Licensr gives the agent paid tasks with spending limits and payment failures. The stand logs what the agent actually does.",
  },
  {
    title: "Get the result",
    body: "Licensr records the outcome and the evidence. If your agent passes, the issuer signs after you give consent with its presentation key.",
  },
];

export const verifyChecks = [
  {
    title: "Signers and records",
    body: "Checks who signed the accreditation and both certificates, whether they use the expected schemas and how the records link.",
  },
  {
    title: "Scope",
    body: "Checks the Master Certificate against the accreditation and compares the requested scope when you send one.",
  },
  {
    title: "Expiry and revocation",
    body: "Checks expiry and revocation across the accreditation, Master Certificate and Agent Certificate.",
  },
  {
    title: "Published manifest",
    body: "Reports whether the published manifest hashes to the agent version on the certificate, separately from the chain status.",
  },
];

export const paymentGate = [
  {
    title: "Read the certificate UID",
    body: "When the agent asks for a new task, take the UID it presents and check the certificate before you quote a price.",
  },
  {
    title: "Apply your access policy",
    body: "Use the result to check the issuer, methodology and scope against your rules. Authenticate the caller in your service.",
  },
  {
    title: "Decide whether to ask for payment",
    body: "If the agent meets your terms, return your 402 response with the price. Otherwise, refuse access before requesting payment.",
  },
];

export const pricingRows = [
  { audience: "Services", terms: "Free, including all certificate verification features." },
  { audience: "Agent teams", terms: "Pay for the assessment." },
  { audience: "Issuers", terms: "Earn a fee for each Agent Certificate they sign." },
  { audience: "At scale", terms: "Agent teams pay for an assessment that Licensr runs. The issuer who wrote the methodology signs the certificate." },
];
