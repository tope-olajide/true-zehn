/**
 * Generic connector framework (Tasks 30 and 31). A provider is data plus a few functions: how to
 * sign in (OAuth), who connected, how to page through history, how to verify and read webhooks,
 * and how to turn its records into TrueZehn activity. The engine does the rest (tokens, storage,
 * idempotent inserts, member mapping, runs, notifications). Function-safe: no framework imports.
 */

export type ProviderId = "jira" | "confluence" | "asana" | "notion";
export type AppId = "atlassian" | "asana" | "notion";

export type Tokens = { accessToken: string; refreshToken: string | null; expiresAt: number | null };

/** One record from a provider, ready to insert into `activities`. `key` must be stable per event. */
export type ExtItem = {
  key: string;
  kind: "shipped" | "progress" | "decision";
  title: string;
  body: string | null;
  url: string | null;
  externalId: string;
  occurredAt: Date;
  user: { id: string | null; name: string | null; email: string | null };
  meta: Record<string, string | number | null>;
};

export type Account = { accountId: string; accountName: string; viewerId: string | null; extra?: Record<string, string> };

export type HttpHeaders = { get(name: string): string | null };

export type ConnCtx = { accessToken: string; accountId: string; extra: Record<string, string>; since: Date };

export type WebhookCheck =
  | { kind: "ok"; accountId: string | null; deliveryId: string; payload: Record<string, unknown> }
  | { kind: "handshake"; respond: Response }
  | { kind: "reject"; status: number; reason: string };

export type ProviderDef = {
  id: ProviderId;
  app: AppId;
  label: string;
  /** What arrives in Activity, shown on the Integrations card. */
  description: string;
  oauth: {
    authorizeUrl: string;
    tokenUrl: string;
    scopes: string[];
    scopeSeparator?: string;
    extraAuthorize?: Record<string, string>;
    /** "body-json" (Atlassian), "body-form" (Asana), "basic-json" (Notion). */
    tokenStyle: "body-json" | "body-form" | "basic-json";
  };
  account(tokens: Tokens, tokenResponse: Record<string, unknown>): Promise<Account>;
  /** Pages through history since ctx.since; yields normalized items. */
  history(ctx: ConnCtx): AsyncGenerator<ExtItem[]>;
  webhook?: {
    verify(raw: string, headers: HttpHeaders, url: URL, secrets: { appSecret: string | null; connectionSecret: (key: string) => Promise<string | null>; saveHandshake: (key: string, value: string) => Promise<boolean> }): Promise<WebhookCheck>;
    /** Items from a batch of verified payloads for one account (may call the API, e.g. Asana and Notion send ids only). */
    items(payloads: Record<string, unknown>[], ctx: ConnCtx): Promise<ExtItem[]>;
  };
  /** After connecting (or daily): register or refresh webhooks; returns config to keep on the connection. */
  afterConnect?(ctx: ConnCtx & { origin: string; connectionId: string; config: Record<string, unknown>; expectHandshake: (key: string) => Promise<void> }): Promise<Record<string, unknown>>;
  /** Daily upkeep (webhook refresh, incremental sync). */
  daily?: { refreshWebhooks?: boolean; incremental?: boolean };
  setup: { consoleUrl: string; steps: string[]; needsWebhookSecret: boolean; webhookSecretLabel?: string };
};
