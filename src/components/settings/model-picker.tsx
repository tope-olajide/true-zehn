"use client";

import { StarIcon } from "lucide-react";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FormError, PendingButton } from "@/components/shared/form-bits";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { saveModelPolicyAction, saveMyModelAction, type ModelState } from "@/server/models/actions";
import { cn } from "cn";

export type ModelOption = { id: string; label: string; provider: string; stars: number; credits: number };

export const STAR_WORDS = ["", "Lightest", "Light", "Moderate", "Heavy", "Heaviest"] as const;

const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
const fmtCredits = (c: number) => (c < 0.01 ? "under 0.01" : c < 1 ? c.toFixed(2) : c.toFixed(1));

/** Five stars, filled up to the model's cost rating. */
export function CostStars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={`Credit use ${value} of 5: ${STAR_WORDS[value]}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <StarIcon key={i} aria-hidden className={cn("size-4", i <= value ? "fill-amber-500 text-amber-500" : "text-muted-foreground/40")} />
      ))}
    </span>
  );
}

function useToast(state: ModelState) {
  const last = useRef<ModelState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok && state.message) toast.success(state.message);
  }, [state]);
}

function Options({ models, maxStars }: { models: ModelOption[]; maxStars: number }) {
  const groups = useMemo(() => {
    const g = new Map<string, ModelOption[]>();
    for (const m of models) g.set(m.provider, [...(g.get(m.provider) ?? []), m]);
    return [...g.entries()];
  }, [models]);
  return groups.map(([provider, list]) => (
    <NativeSelectOptGroup key={provider} label={provider}>
      {list.map((m) => (
        <NativeSelectOption key={m.id} value={m.id} disabled={m.stars > maxStars}>
          {`${m.label}  ${stars(m.stars)}  ~${fmtCredits(m.credits)} credits per brief${m.stars > maxStars ? " (above the owner's limit)" : ""}`}
        </NativeSelectOption>
      ))}
    </NativeSelectOptGroup>
  ));
}

function Detail({ m }: { m: ModelOption | undefined }) {
  if (!m) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
      <span className="font-medium">{m.label}</span>
      <CostStars value={m.stars} />
      <span className="text-muted-foreground">
        {STAR_WORDS[m.stars]} · about {fmtCredits(m.credits)} credits per Morning Brief ({Math.max(1, Math.floor(1 / Math.max(m.credits, 0.0001)))} briefs per credit)
      </span>
    </div>
  );
}

export function StarLegend() {
  return (
    <ul className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
      {[1, 2, 3, 4, 5].map((n) => (
        <li key={n} className="flex items-center gap-2">
          <CostStars value={n} className="[&_svg]:size-3" /> {STAR_WORDS[n]}
          {n === 1 ? " (best for everyday briefs)" : n === 5 ? " (uses credits fastest)" : ""}
        </li>
      ))}
    </ul>
  );
}

/** Settings → AI model: each person picks the model for their own AI features. */
export function MyModelForm({ models, current, defaultId, defaultLabel, maxStars }: { models: ModelOption[]; current: string; defaultId: string; defaultLabel: string; maxStars: number }) {
  const [state, action] = useActionState<ModelState, FormData>(saveMyModelAction, {});
  const [value, setValue] = useState(current);
  useToast(state);
  const selected = models.find((m) => m.id === value);
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="ai-model">Model for your AI features</FieldLabel>
        <NativeSelect id="ai-model" name="model" value={value} onChange={(e) => setValue(e.target.value)} className="w-full max-w-xl">
          <NativeSelectOption value="">{`Instance default (${defaultLabel})`}</NativeSelectOption>
          <Options models={models} maxStars={maxStars} />
        </NativeSelect>
        <FieldDescription>Used for your Morning Brief, Ask Zehn, drafts, summaries and recaps. More stars means more credits per answer; the owner allows up to {maxStars}.</FieldDescription>
      </Field>
      <Detail m={selected ?? models.find((m) => m.id === defaultId)} />
      <FormError error={state.error} />
      <PendingButton size="sm" className="self-start" pendingLabel="Saving…">
        Save model
      </PendingButton>
    </form>
  );
}

/** Admin → Usage & limits: the instance default and the costliest model people may pick. */
export function ModelPolicyForm({ models, defaultModel, maxStars }: { models: ModelOption[]; defaultModel: string; maxStars: number }) {
  const [state, action] = useActionState<ModelState, FormData>(saveModelPolicyAction, {});
  const [value, setValue] = useState(defaultModel);
  const [limit, setLimit] = useState(String(maxStars));
  useToast(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <Field>
          <FieldLabel htmlFor="ai-default-model">Default model</FieldLabel>
          <NativeSelect id="ai-default-model" name="defaultModel" value={value} onChange={(e) => setValue(e.target.value)} className="w-full">
            <Options models={models} maxStars={Number(limit)} />
          </NativeSelect>
          <FieldDescription>Used by everyone who hasn&apos;t picked their own, and by scheduled answers.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="ai-max-stars">Costliest model people can pick</FieldLabel>
          <NativeSelect id="ai-max-stars" name="maxStars" value={limit} onChange={(e) => setLimit(e.target.value)} className="w-full">
            {[1, 2, 3, 4, 5].map((n) => (
              <NativeSelectOption key={n} value={String(n)}>{`${stars(n)} ${STAR_WORDS[n]}`}</NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Detail m={models.find((m) => m.id === value)} />
      <FormError error={state.error} />
      <PendingButton size="sm" variant="outline" className="self-start" pendingLabel="Saving…">
        Save model settings
      </PendingButton>
    </form>
  );
}
