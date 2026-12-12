"use client";

import { MicIcon, MicOffIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>; resultIndex: number }) => void) | null;
  onend: (() => void) | null;
};

const noSubscribe = () => () => {};
function ctor(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Optional dictation into a textarea (FR-096), using the browser's speech recognition. Hidden
 * where unsupported. The title explains that the browser's own speech service may process audio.
 */
export function DictationButton({ targetId, label }: { targetId: string; label: string }) {
  const supported = useSyncExternalStore(noSubscribe, () => ctor() !== null, () => false);
  const [on, setOn] = useState(false);
  const rec = useRef<Recognition | null>(null);
  useEffect(() => () => rec.current?.stop(), []);
  if (!supported) return null;
  const toggle = () => {
    if (on) {
      rec.current?.stop();
      return;
    }
    const C = ctor();
    if (!C) return;
    const r = new C();
    r.lang = document.documentElement.lang || "en";
    r.interimResults = false;
    r.continuous = true;
    r.onresult = (e) => {
      const el = document.getElementById(targetId) as HTMLTextAreaElement | null;
      if (!el) return;
      let add = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) add += e.results[i][0].transcript;
      if (add) {
        el.value = `${el.value}${el.value && !el.value.endsWith(" ") ? " " : ""}${add.trim()}`;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    r.onend = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  };
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      onClick={toggle}
      aria-pressed={on}
      title="Uses your browser's speech recognition, which may send audio to the browser maker's service. Nothing is recorded by TrueZehn."
    >
      {on ? <MicOffIcon data-icon="inline-start" /> : <MicIcon data-icon="inline-start" />}
      {on ? "Stop dictation" : `Dictate ${label}`}
    </Button>
  );
}
