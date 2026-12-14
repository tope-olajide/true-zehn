/**
 * Generic connector framework (Tasks 30 and 31). A provider is data plus a few functions: how to
 * sign in (OAuth), who connected, how to page through history, how to verify and read webhooks,
 * and how to turn its records into TrueZehn activity. The engine does the rest (tokens, storage,
 * idempotent inserts, member mapping, runs, notifications). Function-safe: no framework imports.
 */

export type ProviderId = "jira" | "confluence" | "asana" | "notion" | "gitlab" | "bitbucket" | "azure-devops" | "trello" | "shortcut" | "monday" | "bugsnag" | "zoom" | "google-calendar" | "outlook-calendar";
export type AppId = "atlassian" | "asana" | "notion" | "gitlab" | "bitbucket" | "microsoft" | "google" | "zoom" | "trello";

/** Time off read from a calendar (Task 31); becomes leave, so check-in reminders skip those days. */
export type LeaveItem = { externalId: string; startsOn: string; endsOn: string; note: string };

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
  app: AppId | null;
  label: string;
  /** What arrives in Activity, shown on the Integrations card. */
  description: string;
  /** Connected by a person for themselves (calendars); otherwise by a workspace admin for everyone. */
  personal?: boolean;
  /** Token connectors (no OAuth app): the person pastes a token; `app` is set only if a key is also needed (Trello). */
  token?: { fields: { name: string; label: string; secret?: boolean }[]; help: string; authorizeLink?: (appKey: string) => string };
  oauth?: {
    authorizeUrl: string;
    tokenUrl: string;
    scopes: string[];
    scopeSeparator?: string;
    extraAuthorize?: Record<string, string>;
    /** "body-json" (Atlassian), "body-form" (Asana), "basic-json" (Notion). */
    tokenStyle: "body-json" | "body-form" | "basic-json" | "basic-form";
  };
  account(tokens: Tokens, tokenResponse: Record<string, unknown>, extra?: Record<string, string>): Promise<Account>;
  /** Calendars: time off in a window around today. */
  leave?(ctx: ConnCtx): Promise<LeaveItem[]>;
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
  setup: { consoleUrl: string; steps: string[]; needsWebhookSecret: boolean; webhookSecretLabel?: string; secretOptional?: boolean };
};
