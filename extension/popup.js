// TrueZehn "Save to Library" popup. Works in Chrome, Edge and Firefox (Manifest V3).
// The capture token can only save to your own Library; revoke it any time in TrueZehn.
const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const status = (text, href) => {
  const el = $("status");
  el.textContent = text;
  if (href) {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = " Open it";
    el.append(a);
  }
};

async function activeTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function selection(tabId) {
  try {
    const [r] = await api.scripting.executeScript({ target: { tabId }, func: () => String(getSelection() || "").slice(0, 2000) });
    return r?.result || "";
  } catch {
    return ""; // pages like the browser's own settings can't be read
  }
}

async function show() {
  const { site, token } = await api.storage.local.get(["site", "token"]);
  $("setup").hidden = Boolean(site && token);
  $("save").hidden = !(site && token);
  if (site && token) {
    const tab = await activeTab();
    $("title").value = tab?.title ?? "";
    $("notes").value = tab?.id ? await selection(tab.id) : "";
  }
}

$("connect").addEventListener("click", async () => {
  let site;
  try {
    site = new URL($("site").value.trim()).origin;
  } catch {
    return status("Enter your TrueZehn address, like https://truezehn.netlify.app");
  }
  const token = $("token").value.trim();
  if (!/^tzct_[A-Za-z0-9_-]{43}$/.test(token)) return status("That isn't a capture token. It starts with tzct_.");
  // Ask for permission to talk to this one site only.
  const granted = await api.permissions.request({ origins: [`${site}/*`] });
  if (!granted) return status("Permission is needed to send pages to your TrueZehn site.");
  await api.storage.local.set({ site, token });
  status("Connected.");
  show();
});

$("disconnect").addEventListener("click", async () => {
  await api.storage.local.remove(["site", "token"]);
  status("Disconnected. Revoke the token in TrueZehn if you no longer need it.");
  show();
});

$("send").addEventListener("click", async () => {
  const button = $("send");
  button.disabled = true;
  status("Saving…");
  try {
    const { site, token } = await api.storage.local.get(["site", "token"]);
    const tab = await activeTab();
    if (!tab?.url || !/^https?:/.test(tab.url)) return status("Only web pages can be saved.");
    const res = await fetch(`${site}/api/v1/library`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        url: tab.url,
        title: $("title").value.trim() || undefined,
        notes: $("notes").value.trim() || undefined,
        topics: $("topics").value.trim() || undefined,
        visibility: $("share").checked ? "workspace" : "private",
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) return status(`${body.error ?? "The token was refused."} Disconnect and connect again with a new token.`);
    if (!res.ok) return status(body.error ?? `Couldn't save (HTTP ${res.status}).`);
    status(body.warning ? `Saved. ${body.warning}` : "Saved to your Library.", body.url);
  } catch {
    status("Couldn't reach TrueZehn. Check your connection.");
  } finally {
    button.disabled = false;
  }
});

show();
