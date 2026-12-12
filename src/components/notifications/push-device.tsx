"use client";

import { BellRingIcon, SmartphoneIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { generatePushKeysAction, pushPublicKeyAction, removePushKeysAction, subscribeAction, testPushAction, unsubscribeAction } from "@/server/push/actions";

const noSubscribe = () => () => {};
const support = () => (typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? Notification.permission : "unsupported");

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return `${browser}${os ? ` on ${os}` : ""}`;
}

/**
 * Explain-then-ask (FR-085): nothing asks the browser for permission until the person reads what
 * push is for and clicks the button.
 */
export function PushDevice({ configured, devices, testPath }: { configured: boolean; devices: { id: string; label: string; lastSuccess: string | null; lastError: string | null }[]; testPath: string }) {
  const router = useRouter();
  const permission = useSyncExternalStore(noSubscribe, support, () => "default");
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string>();

  const enable = () =>
    start(async () => {
      setErr(undefined);
      try {
        const key = await pushPublicKeyAction();
        if (!key) return setErr("Push isn't set up on this instance yet.");
        const result = await Notification.requestPermission();
        if (result !== "granted") return setErr("Your browser blocked notifications. Allow them for this site in the browser's site settings, then try again.");
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }));
        const r = await subscribeAction(sub.toJSON(), deviceLabel());
        if (!r.ok) return setErr(r.error);
        toast.success("Push is on for this device");
        router.refresh();
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        setErr(/Registration failed|push service/i.test(msg) ? "This browser couldn't reach its push service. Check you're online and not in a private window, then try again." : msg || "Couldn't turn on push.");
      }
    });

  if (!configured) {
    return <p className="text-sm text-muted-foreground">Browser push: <Badge variant="muted">Not configured</Badge> The instance owner turns it on in Admin → Browser push.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Push sends a notification to this device even when TrueZehn isn&apos;t open: for example when someone is waiting on you or your brief is ready. It follows your preferences above, including quiet hours and focus mode. You can turn it off any time.
      </p>
      {permission === "unsupported" ? (
        <p className="text-sm text-muted-foreground">This browser doesn&apos;t support push. On iPhone and iPad, add TrueZehn to your Home Screen first.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={enable} disabled={busy}>
            {busy ? <Spinner data-icon="inline-start" /> : <BellRingIcon data-icon="inline-start" />}
            {permission === "granted" ? "Turn on push on this device" : "Allow notifications on this device"}
          </Button>
          {devices.length ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  const r = await testPushAction(testPath);
                  toast[r.ok ? "success" : "error"](r.message);
                  router.refresh();
                })
              }
            >
              Send a test push
            </Button>
          ) : null}
        </div>
      )}
      {err ? (
        <Alert variant="destructive">
          <AlertDescription>{err}</AlertDescription>
        </Alert>
      ) : null}
      {devices.length ? (
        <ul className="flex flex-col gap-1 text-sm" aria-label="Devices with push">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-2">
              <SmartphoneIcon className="size-4 text-muted-foreground" aria-hidden />
              <span className="flex-1">
                {d.label}
                <span className="text-xs text-muted-foreground">{d.lastError ? ` · last error: ${d.lastError}` : d.lastSuccess ? ` · last delivered ${d.lastSuccess}` : " · nothing sent yet"}</span>
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${d.label}`}
                onClick={() =>
                  start(async () => {
                    await unsubscribeAction(d.id);
                    router.refresh();
                  })
                }
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No devices yet.</p>
      )}
    </div>
  );
}

export function PushAdmin({ configured, created }: { configured: boolean; created: string | null }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<unknown>, msg: string) =>
    start(async () => {
      await fn();
      toast.success(msg);
      router.refresh();
    });
  return configured ? (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Browser push: <Badge variant="success">Configured</Badge>
        {created ? <span className="text-muted-foreground"> since {created}</span> : null}
      </p>
      <p className="text-muted-foreground">People turn it on per device in Settings → Notifications.</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={() => confirm("New keys sign out every device from push; people must turn it on again. Continue?") && run(generatePushKeysAction, "New push keys generated")}>
          Regenerate keys
        </Button>
        <Button variant="ghost" size="sm" className="text-destructive" disabled={busy} onClick={() => confirm("Turn off browser push for everyone?") && run(removePushKeysAction, "Browser push turned off")}>
          Turn off
        </Button>
      </div>
    </div>
  ) : (
    <div className="flex flex-col gap-3 text-sm">
      <p>
        Browser push: <Badge variant="muted">Not configured</Badge>
      </p>
      <p className="text-muted-foreground">One click creates this instance&apos;s push keys (VAPID). They&apos;re stored encrypted, cost nothing, and need no third-party account.</p>
      <Button size="sm" className="self-start" disabled={busy} onClick={() => run(generatePushKeysAction, "Browser push is on")}>
        {busy ? <Spinner data-icon="inline-start" /> : null}
        Turn on browser push
      </Button>
    </div>
  );
}
