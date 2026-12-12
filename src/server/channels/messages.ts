/**
 * Message builders for email, Slack and Microsoft Teams (FR-015, FR-085). Pure and function-safe.
 * Every message carries a link back to the record in TrueZehn; content is escaped for each format.
 */
export type Message = {
  title: string;
  body?: string | null;
  url: string; // absolute
  lines?: string[];
  /** Shown small at the end, e.g. why you got this and where to change it. */
  footer?: string | null;
  action?: string; // button label
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Slack mrkdwn needs only &, < and > escaped; the rest is literal text. */
export function escapeSlack(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function safeUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "about:blank";
  } catch {
    return "about:blank";
  }
}

export type EmailContent = { subject: string; text: string; html: string };

export function emailMessage(m: Message): EmailContent {
  const url = safeUrl(m.url);
  const action = m.action ?? "Open in TrueZehn";
  const lines = (m.lines ?? []).slice(0, 12).map((l) => clip(l, 300));
  const parts = [m.title];
  if (m.body) parts.push(m.body);
  parts.push(...lines.map((l) => `- ${l}`), "", `${action}: ${url}`);
  if (m.footer) parts.push("", m.footer);
  const text = parts.join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1c1a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e4df;border-radius:12px">
<tr><td style="padding:24px">
<p style="margin:0 0 4px;font-size:12px;color:#6b6b66">TrueZehn</p>
<h1 style="margin:0 0 12px;font-size:18px;line-height:1.4">${escapeHtml(clip(m.title, 200))}</h1>
${m.body ? `<p style="margin:0 0 12px;font-size:14px;line-height:1.6">${escapeHtml(clip(m.body, 1000))}</p>` : ""}
${lines.length ? `<ul style="margin:0 0 16px;padding-left:20px;font-size:14px;line-height:1.6">${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>` : ""}
<a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 16px;background:#1c1c1a;color:#ffffff;border-radius:8px;text-decoration:none;font-size:14px">${escapeHtml(action)}</a>
${m.footer ? `<p style="margin:20px 0 0;font-size:12px;color:#6b6b66">${escapeHtml(m.footer)}</p>` : ""}
</td></tr></table></td></tr></table></body></html>`;
  return { subject: clip(m.title, 150), text, html };
}

export type SlackContent = { text: string; blocks: unknown[]; unfurl_links: false; unfurl_media: false };

export function slackMessage(m: Message): SlackContent {
  const url = safeUrl(m.url);
  const lines = (m.lines ?? []).slice(0, 10).map((l) => `• ${escapeSlack(clip(l, 300))}`);
  const section = [`*${escapeSlack(clip(m.title, 200))}*`, m.body ? escapeSlack(clip(m.body, 1000)) : null, ...lines].filter(Boolean).join("\n");
  const blocks: unknown[] = [
    { type: "section", text: { type: "mrkdwn", text: clip(section, 2900) } },
    { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: clip(m.action ?? "Open in TrueZehn", 70) }, url }] },
  ];
  if (m.footer) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: escapeSlack(clip(m.footer, 300)) }] });
  // `text` is the notification preview and the fallback for clients without blocks.
  return { text: clip(m.body ? `${m.title}: ${m.body}` : m.title, 300), blocks, unfurl_links: false, unfurl_media: false };
}

/** Teams Workflows webhooks take a message with an Adaptive Card attachment. */
export function teamsMessage(m: Message) {
  const url = safeUrl(m.url);
  const body: unknown[] = [{ type: "TextBlock", text: clip(m.title, 200), weight: "Bolder", size: "Medium", wrap: true }];
  if (m.body) body.push({ type: "TextBlock", text: clip(m.body, 1000), wrap: true });
  for (const l of (m.lines ?? []).slice(0, 10)) body.push({ type: "TextBlock", text: `• ${clip(l, 300)}`, wrap: true, spacing: "Small" });
  if (m.footer) body.push({ type: "TextBlock", text: clip(m.footer, 300), wrap: true, isSubtle: true, size: "Small", spacing: "Medium" });
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        contentUrl: null,
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          msteams: { width: "Full" },
          body,
          actions: [{ type: "Action.OpenUrl", title: clip(m.action ?? "Open in TrueZehn", 40), url }],
        },
      },
    ],
  };
}

/** One message summarising held notifications (Daily digest). */
export function digestMessage(items: { title: string; body: string | null }[], url: string, footer: string): Message {
  const n = items.length;
  return {
    title: `Your TrueZehn digest: ${n} ${n === 1 ? "update" : "updates"}`,
    body: null,
    lines: items.slice(0, 12).map((i) => (i.body ? `${i.title}: ${i.body}` : i.title)).concat(n > 12 ? [`and ${n - 12} more`] : []),
    url,
    footer,
    action: "Open notifications",
  };
}
