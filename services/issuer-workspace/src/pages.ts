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
<p id="admin-link" hidden><a href="/admin">Issuer applications (admin)</a></p><button id="logout">Sign out</button></div>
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
