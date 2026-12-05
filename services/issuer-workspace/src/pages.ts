import type { AuthorizationRequest } from "./oauth";

const STYLE = `body{font:15px/1.5 system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#111;background:#fff}
h1{font-size:22px}button{font:inherit;padding:8px 14px;margin:4px 8px 4px 0;cursor:pointer}
.muted{color:#666}.error{color:#b00020;white-space:pre-wrap}.card{border:1px solid #ddd;border-radius:8px;padding:12px;margin:12px 0}
label{display:block;margin:6px 0}select,input[type=text]{font:inherit;padding:6px;width:100%;box-sizing:border-box}code{word-break:break-all}`;

const WALLET_JS = `
const $ = id => document.getElementById(id);
async function api(path, method = "GET", data) {
  const response = await fetch(path, {
    method, credentials: "same-origin",
    headers: data === undefined ? {} : { "content-type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((body.error && body.error.message) || body.error_description || response.statusText);
  return body;
}
function hex(text) {
  return "0x" + Array.from(new TextEncoder().encode(text), b => b.toString(16).padStart(2, "0")).join("");
}
const BASE_CHAIN = "0x2105";
async function ensureBase() {
  const chainId = await window.ethereum.request({ method: "eth_chainId" });
  if (String(chainId).toLowerCase() === BASE_CHAIN) return;
  if (!confirm("Licensr sign-in uses Base (chain ID 8453). Switch the wallet to Base?")) {
    throw new Error("Switch the wallet to Base (chain ID 8453) to sign in.");
  }
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE_CHAIN }] });
  } catch (error) {
    if (!error || error.code !== 4902) throw new Error("Switch the wallet to Base (chain ID 8453) to sign in.");
    await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{
      chainId: BASE_CHAIN, chainName: "Base", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: ["https://mainnet.base.org"], blockExplorerUrls: ["https://basescan.org"],
    }] });
  }
  const switched = await window.ethereum.request({ method: "eth_chainId" });
  if (String(switched).toLowerCase() !== BASE_CHAIN) throw new Error("Switch the wallet to Base (chain ID 8453) to sign in.");
}
async function signIn() {
  if (!window.ethereum) throw new Error("No EVM wallet found. Install MetaMask, Rabby or another EOA wallet.");
  const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
  await ensureBase();
  const challenge = await api("/auth/nonce", "POST", { address });
  const signature = await window.ethereum.request({ method: "personal_sign", params: [hex(challenge.message), address] });
  return api("/auth/verify", "POST", { message: challenge.message, signature });
}
async function currentSession() {
  try { return await api("/auth/session"); } catch { return null; }
}
function fail(error) { $("error").textContent = error instanceof Error ? error.message : String(error); }
`;

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
}

/** JSON for an inline <script type="application/json"> element. */
function inlineJson(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function page(title: string, body: string, script: string) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body>${body}
<script nonce="${nonce}">${WALLET_JS}${script}</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function errorPage(message: string, status = 400) {
  const response = page("Licensr authorization error", `<h1>Authorization error</h1><p class="error">${escapeHtml(message)}</p>`, "");
  return new Response(response.body, { status, headers: response.headers });
}

export function consentPage(request: AuthorizationRequest, params: Record<string, string>) {
  const data = {
    params,
    clientName: request.clientName,
    redirectHost: new URL(request.redirectUri).host,
    scopes: request.requestedScopes,
  };
  return page("Connect MCP client to Licensr", `
<h1>Connect an MCP client</h1>
<p><b id="client"></b> asks for access to one Licensr project. After approval it returns to <code id="redirect"></code>.</p>
<p class="muted">The client works with one project only. Accepting proposals, running the matrix and submitting packages stay in the workspace.</p>
<div id="signin" hidden><p>Sign in with the wallet you use as an issuer.</p><button id="signin-button">Sign in with wallet</button></div>
<div id="consent" hidden>
  <p>Signed in as <code id="address"></code></p>
  <label>Project <select id="project"></select></label>
  <div id="scopes"></div>
  <button id="approve">Allow</button><button id="deny">Deny</button>
</div>
<p id="error" class="error"></p>
<script type="application/json" id="request">${inlineJson(data)}</script>`, `
const request = JSON.parse($("request").textContent);
const scopeText = { "project:read": "Read the project, step, documents and proposals",
  "project:propose": "Propose changes for your review", "project:check": "Run draft checks" };
$("client").textContent = request.clientName;
$("redirect").textContent = request.redirectHost;
for (const scope of request.scopes) {
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox"; box.value = scope; box.checked = true; box.name = "scope";
  label.append(box, " " + scope + ": " + (scopeText[scope] || scope));
  $("scopes").append(label);
}
async function load() {
  $("error").textContent = "";
  const session = await currentSession();
  $("signin").hidden = !!session;
  $("consent").hidden = !session;
  if (!session) return;
  $("address").textContent = session.address;
  try {
    const projects = await api("/studio/projects");
    $("project").replaceChildren(...projects.map(project => {
      const option = document.createElement("option");
      option.value = project.id; option.textContent = project.name;
      return option;
    }));
    if (!projects.length) fail("Create a project in the workspace first.");
  } catch (error) { fail(error); }
}
async function decide(decision) {
  try {
    const scopes = [...document.querySelectorAll("input[name=scope]:checked")].map(box => box.value);
    const result = await api("/oauth/authorize", "POST", { ...request.params, projectId: $("project").value, scopes, decision });
    location.assign(result.redirect);
  } catch (error) { fail(error); }
}
$("signin-button").onclick = () => signIn().then(load, fail);
$("approve").onclick = () => decide("approve");
$("deny").onclick = () => decide("deny");
load();`);
}

export function loginPage() {
  return page("Licensr sign-in", `
<h1>Licensr issuer workspace</h1>
<div id="signin" hidden><button id="signin-button">Sign in with wallet</button>
<p class="muted">You sign a message for Base (chain ID 8453). It does not send a transaction or authorize issuance.</p></div>
<div id="signed" hidden><p>Signed in as <code id="address"></code></p><p id="status"></p>
<p id="admin-link" hidden><a href="/admin">Issuer applications (admin)</a> · <a href="/admin/accreditation">Package accreditation (admin)</a></p>
<p><a href="/master">Master Certificate</a></p><button id="logout">Sign out</button></div>
<p id="error" class="error"></p>`, `
async function load() {
  const session = await currentSession();
  $("signin").hidden = !!session;
  $("signed").hidden = !session;
  if (!session) return;
  const next = new URLSearchParams(location.search).get("next");
  if (next) {
    let target = null;
    try { target = new URL(next, location.origin); } catch { target = null; }
    if (target && target.origin === location.origin) return location.assign(target.href);
  }
  $("address").textContent = session.address;
  $("admin-link").hidden = !session.admin;
  try {
    const issuer = await api("/issuer");
    $("status").textContent = "Application status: " + issuer.status;
  } catch (error) { fail(error); }
}
$("signin-button").onclick = () => signIn().then(load, fail);
$("logout").onclick = () => api("/auth/logout", "POST", {}).then(load, fail);
load();`);
}

export function adminPage() {
  return page("Licensr issuer applications", `
<h1>Issuer applications</h1>
<p><a href="/admin/accreditation">Package accreditation</a></p>
<div id="signin" hidden><button id="signin-button">Sign in with admin wallet</button></div>
<div id="queue" hidden>
  <p>Admin <code id="address"></code></p>
  <label>Status <select id="status">
    <option value="submitted">Submitted</option><option value="needs_info">Needs info</option>
    <option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>
  <div id="list"></div>
</div>
<p id="error" class="error"></p>`, `
function field(name, value) {
  const row = document.createElement("div");
  const label = document.createElement("b");
  label.textContent = name + ": ";
  row.append(label, value == null ? "" : String(value));
  return row;
}
async function load() {
  $("error").textContent = "";
  const session = await currentSession();
  $("signin").hidden = !!session;
  $("queue").hidden = !session;
  if (!session) return;
  $("address").textContent = session.address;
  if (!session.admin) return fail("This wallet is not in ADMIN_ADDRESSES.");
  try {
    const items = await api("/admin/applications?status=" + encodeURIComponent($("status").value));
    $("list").replaceChildren(...items.map(item => {
      const card = document.createElement("div");
      card.className = "card";
      const profile = item.profile || {};
      card.append(field("Application", item.id), field("Issuer", item.issuerAddress), field("Status", item.status),
        field("Submitted", item.submittedAt), field("Name", profile.name), field("Contact", profile.contact),
        field("Expertise", profile.expertise), field("Experience", profile.experience),
        field("Links", (profile.links || []).join(" ")), field("Last decision", item.adminComment));
      if (item.status === "submitted") {
        const comment = document.createElement("input");
        comment.type = "text"; comment.placeholder = "Reason or question (required)";
        card.append(comment);
        for (const [action, text] of [["approve", "Approve"], ["needs_info", "Ask for details"], ["reject", "Reject"]]) {
          const button = document.createElement("button");
          button.textContent = text;
          button.onclick = () => api("/admin/applications/" + encodeURIComponent(item.id) + "/" + action, "POST", { comment: comment.value })
            .then(load, fail);
          card.append(button);
        }
      }
      return card;
    }));
    if (!items.length) $("list").textContent = "No applications.";
  } catch (error) { fail(error); }
}
$("signin-button").onclick = () => signIn().then(load, fail);
$("status").onchange = load;
load();`);
}

const DOM_JS = `
function el(tag, text, attrs) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = String(text);
  for (const [key, value] of Object.entries(attrs || {})) node[key] = value;
  return node;
}
function field(name, value) {
  const row = el("div");
  row.append(el("b", name + ": "), value == null ? "" : String(value));
  return row;
}
function input(placeholder, value) { return el("input", null, { type: "text", placeholder, value: value == null ? "" : String(value) }); }
function button(text, action) {
  const node = el("button", text);
  node.onclick = async () => { node.disabled = true; $("error").textContent = ""; try { await action(); } catch (error) { fail(error); } finally { node.disabled = false; } };
  return node;
}
function unix(dateValue) {
  const ms = new Date(dateValue + "T00:00:00Z").getTime();
  if (!Number.isFinite(ms)) throw new Error("Pick a date");
  return Math.floor(ms / 1000);
}
function dateInput(seconds) { return el("input", null, { type: "date", value: new Date(seconds * 1000).toISOString().slice(0, 10) }); }
function when(seconds) { return seconds ? new Date(seconds * 1000).toISOString() : "no expiry"; }
function table(headers, rows) {
  const node = el("table");
  const head = el("tr");
  head.append(...headers.map(name => el("th", name)));
  node.append(head);
  for (const cells of rows) { const row = el("tr"); row.append(...cells.map(cell => el("td", cell))); node.append(row); }
  return node;
}
`;

export function accreditationPage() {
  return page("Licensr package accreditation", `
<h1>Package accreditation</h1>
<p><a href="/admin">Issuer applications</a></p>
<div id="signin" hidden><button id="signin-button">Sign in with admin wallet</button></div>
<div id="queue" hidden>
  <p>Admin <code id="address"></code></p>
  <label>Status <select id="status">
    <option value="submitted">Submitted</option><option value="needs_reconciliation">Needs reconciliation</option>
    <option value="accreditation_failed">Accreditation failed</option><option value="accredited">Accredited</option>
    <option value="returned">Returned</option><option value="rejected">Rejected</option><option value="all">All</option></select></label>
  <label>Open by digest <input type="text" id="digest" placeholder="64 hex characters"></label>
  <div id="list"></div>
</div>
<p id="error" class="error"></p>`, DOM_JS + `
const post = (digest, action, data) => api("/admin/packages/" + encodeURIComponent(digest) + "/" + action, "POST", data);
function card(item) {
  const node = el("div", null, { className: "card" });
  node.append(field("Digest", item.digest), field("Project", item.projectName + " (" + item.projectId + ")"),
    field("Issuer EOA", item.issuerAddress), field("Revision", item.revision),
    field("Receipt", item.receipt.id + " at " + item.receipt.submittedAt), field("Status", item.status));
  if (item.comment) node.append(field("Comment", item.comment));
  if (item.request) node.append(field("Request", item.request.methodologyId + " / " + item.request.scope + " / until " + when(item.request.expiresAt)));
  if (item.accreditationUid) node.append(field("Accreditation UID", item.accreditationUid), field("Transaction", item.accreditationTxHash),
    field("Accreditation state", item.accreditationState));
  if (item.error) node.append(field("Last error", item.error));
  node.append(el("h3", "Manifest (" + item.files.length + " files)"), table(["Path", "SHA-256"], item.files.map(file => [file.path, file.sha256])));
  if (item.status === "submitted" || item.status === "accreditation_failed") {
    const comment = input("Remark or reason (required for return and reject)");
    const methodology = input("methodologyId", item.defaults.methodologyId);
    const scope = input("scope", (item.request && item.request.scope) || "x402-agent-spending");
    const expires = dateInput(Math.floor(Date.now() / 1000) + 365 * 86400);
    node.append(el("h3", "Decision"), comment,
      button("Return for rework", () => post(item.digest, "return", { comment: comment.value }).then(load)),
      button("Reject", () => post(item.digest, "reject", { comment: comment.value }).then(load)),
      el("h3", "Approve and write the accreditation"), el("label", "methodologyId"), methodology, el("label", "Scope"), scope,
      el("label", "Accreditation expires (UTC)"), expires,
      button("Approve: POST /accreditations", () => post(item.digest, "approve", { methodologyId: methodology.value, scope: scope.value, expiresAt: unix(expires.value) }).then(load)));
    if (item.status === "accreditation_failed") node.append(button("Retry the same request", () => post(item.digest, "retry", {}).then(load)));
  }
  if (item.status === "needs_reconciliation") {
    const uid = input("Accreditation UID (0x...)");
    const tx = input("Transaction hash (0x...)");
    node.append(el("h3", "Reconcile"), el("p", "The outcome is unknown and a retry could write a second accreditation, so retry is closed. Find the EAS Attested event of the Licensr address for this request on Base and bind its UID with its transaction hash. The cabinet checks the receipt, 3 confirmations, the fields and that the record is not older than this approval.", { className: "muted" }),
      el("p", "You confirm the link. The API request carries no digest or operation ID, so the cabinet cannot prove that this transaction came from this approval: another Licensr accreditation with the same fields would pass the same checks. Your admin ID and the transaction hash are written to the history.", { className: "error" }),
      uid, tx, button("I confirm: bind UID by transaction", () => post(item.digest, "bind", { uid: uid.value.trim(), txHash: tx.value.trim() }).then(load)));
  }
  if (item.master) {
    const master = item.master;
    node.append(el("h3", "Master Certificate"), field("Status", master.status));
    if (master.uid) node.append(field("UID", master.uid), field("Transaction", master.txHash),
      field("Record state", master.recordState + (master.recordCheckedAt ? " (checked " + master.recordCheckedAt + ")" : "")));
    if (master.error) node.append(field("Last error", master.error));
    if (master.status === "needs_reconciliation") {
      const uid = input("Master Certificate UID (0x...)");
      const tx = input("Transaction hash (0x...)");
      node.append(el("p", "The issuer's submission has an unknown outcome. Find the Attested event of the issuer EOA with this accreditation as refUID and bind it by its transaction hash. The cabinet accepts only the EAS attestByDelegation call that carries the submitted signature, deadline and signed fields.", { className: "muted" }),
        uid, tx, button("Bind Master Certificate", () => post(item.digest, "master/bind", { uid: uid.value.trim(), txHash: tx.value.trim() }).then(load)),
        el("p", "If no record with this signature exists, close the attempt. The cabinet allows it only when Base shows that the signature can no longer be used. If the record does exist, closing leads to a second certificate.", { className: "muted" }),
        button("Close the attempt", () => confirm("Close this attempt and let the issuer sign again?") ? post(item.digest, "master/close", {}).then(load) : null));
    }
  }
  return node;
}
async function load() {
  $("error").textContent = "";
  const session = await currentSession();
  $("signin").hidden = !!session;
  $("queue").hidden = !session;
  if (!session) return;
  $("address").textContent = session.address;
  if (!session.admin) return fail("This wallet is not in ADMIN_ADDRESSES.");
  try {
    const digest = $("digest").value.trim();
    const items = digest ? [await api("/admin/packages/" + encodeURIComponent(digest))]
      : await api("/admin/packages?status=" + encodeURIComponent($("status").value));
    $("list").replaceChildren(...items.map(card));
    if (!items.length) $("list").textContent = "No packages.";
  } catch (error) { fail(error); }
}
$("signin-button").onclick = () => signIn().then(load, fail);
$("status").onchange = load;
$("digest").onchange = load;
load();`);
}

export function masterPage() {
  return page("Licensr Master Certificate", `
<h1>Master Certificate</h1>
<div id="signin" hidden><button id="signin-button">Sign in with the issuer wallet</button></div>
<div id="projects" hidden></div>
<div id="screen" hidden></div>
<p id="error" class="error"></p>`, DOM_JS + `
const params = new URLSearchParams(location.search);
const projectId = params.get("project");
const projectBase = () => "/studio/projects/" + encodeURIComponent(projectId);
let view = null;
async function wallet() {
  if (!window.ethereum) throw new Error("No EVM wallet found.");
  const chainId = String(await window.ethereum.request({ method: "eth_chainId" })).toLowerCase();
  if (chainId !== BASE_CHAIN) throw new Error("The wallet is on chain " + chainId + ". Switch it to Base mainnet (0x2105, chain ID 8453) before signing.");
  const [account] = await window.ethereum.request({ method: "eth_requestAccounts" });
  if (!account || account.toLowerCase() !== view.issuer.toLowerCase()) throw new Error("The connected wallet is not the issuer EOA " + view.issuer + ".");
  return account;
}
async function sign(expires) {
  const account = await wallet();
  const prepared = await api(projectBase() + "/master/prepare", "POST", { digest: view.digest, expiresAt: unix(expires.value) });
  const typed = prepared.typedData;
  if (prepared.digest !== view.digest) throw new Error("Digest mismatch: the server prepared another package.");
  if (prepared.fields.assessmentHash !== view.assessmentHash || prepared.fields.accreditationUid !== view.accreditation.uid) throw new Error("The prepared fields differ from the screen. Reload.");
  if (typed.domain.chainId !== 8453 || typed.message.attester.toLowerCase() !== account.toLowerCase()) throw new Error("The typed data is not for Base mainnet and this EOA.");
  const chainId = String(await window.ethereum.request({ method: "eth_chainId" })).toLowerCase();
  if (chainId !== BASE_CHAIN) throw new Error("The wallet left Base mainnet. Switch back and sign again.");
  const signature = await window.ethereum.request({ method: "eth_signTypedData_v4", params: [account, JSON.stringify(typed)] });
  await api(projectBase() + "/master/submit", "POST", { digest: view.digest, issuer: account, chainId, signature });
  await load();
}
function render() {
  const screen = $("screen");
  screen.replaceChildren();
  screen.append(field("Issuer EOA", view.issuer), field("Network", view.network + " (chain ID " + view.chainId + ")"), field("Package digest", view.digest));
  if (!view.accreditation) {
    screen.append(el("p", view.reason, { className: "error" }));
  } else {
    screen.append(field("Accreditation UID", view.accreditation.uid), field("Accreditation state", view.accreditation.state), field("Scope", view.scope),
      field("Accreditation expires", when(view.accreditation.expiresAt)), field("Assessment ID", view.assessmentId),
      field("Assessment version", view.assessmentVersion), field("assessmentHash (keccak256 of the assessment file)", view.assessmentHash));
    screen.append(el("h3", "Criteria"), table(["Key", "Title", "min", "max"], view.criteria.map(c => [c.key, c.title, c.min, c.max])));
    const issue = view.issue;
    if (issue) {
      screen.append(el("h3", "Issuance"), field("Status", issue.status));
      if (issue.recordState) {
        screen.append(issue.recordStale
          ? field("Record state", issue.recordState + " as of " + (issue.recordCheckedAt || "issuance") + " (Base could not be read now)")
          : field("Record state", issue.recordState + (issue.recordCheckedAt ? " (checked " + issue.recordCheckedAt + ")" : "")));
      }
      if (issue.error) screen.append(field("Error", issue.error));
      if (issue.uid) screen.append(field("Master Certificate UID", issue.uid), el("a", "Open on EAS", { href: view.explorer, target: "_blank", rel: "noopener" }));
      if (issue.txHash) screen.append(field("Transaction", issue.txHash), el("a", " Open on Basescan", { href: "https://basescan.org/tx/" + issue.txHash, target: "_blank", rel: "noopener" }));
      if (issue.status === "needs_reconciliation") {
        screen.append(el("p", "The last submission has an unknown outcome, so signing again stays closed. Check again reads your EAS nonce and the block time from one confirmed Base block: an expired unused signature reopens signing. If the nonce moved past the signed one, the signature can no longer be used, but it may have written the certificate.", { className: "muted" }),
          button("Check again", async () => { const result = await api(projectBase() + "/master/reconcile", "POST", { digest: view.digest }); await load(); $("error").textContent = result.message; }),
          el("p", "Before closing, look for a Master Certificate of your EOA with this accreditation as refUID on base.easscan.org. If it exists, ask Licensr to bind it; closing would lead to a second certificate.", { className: "muted" }),
          button("Close the attempt and sign again", () => confirm("Close this attempt? Do it only if no certificate with this signature exists.") ? api(projectBase() + "/master/close", "POST", { digest: view.digest }).then(load) : null));
      }
    }
    if (view.ready) {
      const limit = view.accreditation.expiresAt || Math.floor(Date.now() / 1000) + 365 * 86400;
      const expires = dateInput(Math.min(limit, Math.floor(Date.now() / 1000) + 365 * 86400));
      screen.append(el("h3", "Sign"), el("label", "Master Certificate expires (UTC)"), expires,
        el("p", "The wallet signs an EAS delegated attestation (EIP-712) on Base mainnet. Licensr sends the transaction and pays for gas.", { className: "muted" }),
        button("Sign with the issuer wallet", () => sign(expires)));
    } else if (view.reason) {
      screen.append(el("p", view.reason, { className: "muted" }));
    }
  }
  screen.append(el("h3", "Submitted packages"));
  for (const review of view.reviews) {
    const node = el("div", null, { className: "card" });
    node.append(field("Digest", review.digest), field("Status", review.status));
    if (review.accreditationState) node.append(field("Accreditation state", review.accreditationState));
    if (review.masterUid) node.append(field("Master Certificate UID", review.masterUid));
    if (review.comment) node.append(field("Reason", review.comment));
    node.append(field("Next", review.nextAction));
    if (review.status === "accredited" && review.digest !== view.digest) {
      node.append(el("a", "Open this version", { href: "/master?project=" + encodeURIComponent(projectId) + "&digest=" + encodeURIComponent(review.digest) }));
    } else if (review.digest === view.digest) {
      node.append(el("p", "Shown above", { className: "muted" }));
    }
    screen.append(node);
  }
}
async function load() {
  $("error").textContent = "";
  const session = await currentSession();
  $("signin").hidden = !!session;
  if (!session) return;
  try {
    if (!projectId) {
      const projects = await api("/studio/projects");
      $("projects").hidden = false;
      $("projects").replaceChildren(...projects.map(project => { const row = el("p"); row.append(el("a", project.name, { href: "/master?project=" + encodeURIComponent(project.id) })); return row; }));
      if (!projects.length) $("projects").textContent = "No projects.";
      return;
    }
    const digest = params.get("digest");
    view = await api(projectBase() + "/master" + (digest ? "?digest=" + encodeURIComponent(digest) : ""));
    $("screen").hidden = false;
    render();
  } catch (error) { fail(error); }
}
$("signin-button").onclick = () => signIn().then(load, fail);
load();`);
}
