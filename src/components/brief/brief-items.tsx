"use client";

import { ArrowDownIcon, ArrowUpIcon, CheckIcon, EyeOffIcon, HelpCircleIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon, UndoIcon } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { briefItemAction, focusAction } from "@/server/activity/actions";
import { KIND_LABELS } from "@/server/activity/schema";
import type { ActionResult } from "@/server/errors";
import { EvidenceDrawer } from "./evidence-drawer";

export type BriefItemView = {
  id: string;
  kind: keyof typeof KIND_LABELS;
  title: string;
  meta: string;
  when: string;
  whenIso: string;
  reason: string;
  reviewed: boolean;
  isNew?: boolean;
};

type Dates = { format: string; timeZone: string };

const kindVariant: Record<BriefItemView["kind"], "success" | "info" | "destructive" | "outline" | "attention" | "secondary"> = {
  shipped: "success",
  decision: "info",
  blocker: "destructive",
  progress: "outline",
  plan: "secondary",
  action: "attention",
};

/** Submits brief item operations through one hidden form per list (plain form action, no manual transitions). */
function useItemOps(slug: string) {
  const [state, action] = useActionState<ActionResult, FormData>(briefItemAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.error) toast.error(state.error);
  }, [state]);
  const run = (activityId: string, op: string, reason = "") => {
    const f = form.current;
    if (!f) return;
    (f.elements.namedItem("activityId") as HTMLInputElement).value = activityId;
    (f.elements.namedItem("op") as HTMLInputElement).value = op;
    (f.elements.namedItem("reason") as HTMLInputElement).value = reason;
    f.requestSubmit();
  };
  const hiddenForm = (
    <form ref={form} action={action} hidden>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="activityId" />
      <input type="hidden" name="op" />
      <input type="hidden" name="reason" />
    </form>
  );
  return { run, hiddenForm };
}

function DismissDialog({ open, onOpenChange, onConfirm, title }: { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: (reason: string) => void; title: string }) {
  const id = useId();
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Hide this from your brief?</DialogTitle>
          <DialogDescription>&ldquo;{title}&rdquo; stays in the workspace. Only your brief stops showing it.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={id}>Why? (optional, only you see this)</FieldLabel>
          <Textarea id={id} rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not relevant to me" />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onConfirm(reason);
              onOpenChange(false);
            }}
          >
            Hide it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemRow({ item, slug, dates, run, readOnly }: { item: BriefItemView; slug: string; dates: Dates; run: (id: string, op: string, reason?: string) => void; readOnly?: boolean }) {
  const [why, setWhy] = useState(false);
  const [dismiss, setDismiss] = useState(false);
  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={kindVariant[item.kind]}>{KIND_LABELS[item.kind]}</Badge>
          <span className={cn("font-medium", item.reviewed && "text-muted-foreground")}>{item.title}</span>
          {item.isNew && !item.reviewed ? <Badge variant="info">New</Badge> : null}
          {item.reviewed ? (
            <Badge variant="muted">
              <CheckIcon data-icon="inline-start" aria-hidden />
              Reviewed
            </Badge>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          {item.meta} · <time dateTime={item.whenIso}>{item.when}</time>
        </p>
      </div>
      <Button variant="ghost" size="sm" onClick={() => setWhy(true)} aria-label={`Why am I seeing "${item.title}"?`}>
        <HelpCircleIcon data-icon="inline-start" />
        <span className="hidden md:inline">Why?</span>
      </Button>
      {readOnly ? null : (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More for "${item.title}"`}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {item.reviewed ? (
            <DropdownMenuItem onSelect={() => run(item.id, "clear")}>
              <UndoIcon /> Mark not reviewed
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => run(item.id, "reviewed")}>
              <CheckIcon /> Mark reviewed
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setDismiss(true)}>
            <EyeOffIcon /> Hide from my brief
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      )}
      <EvidenceDrawer slug={slug} activityId={item.id} reason={item.reason} open={why} onOpenChange={setWhy} dates={dates} onResolve={(op) => run(item.id, op)} allowResolve={!readOnly} />
      <DismissDialog open={dismiss} onOpenChange={setDismiss} title={item.title} onConfirm={(reason) => run(item.id, "dismissed", reason)} />
    </li>
  );
}

const PREVIEW = 5;

/** A brief section's items: compact by default with "Show all". */
export function BriefItemList({ items, slug, dates, empty, readOnly }: { items: BriefItemView[]; slug: string; dates: Dates; empty: string; readOnly?: boolean }) {
  const { run, hiddenForm } = useItemOps(slug);
  const [all, setAll] = useState(false);
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const shown = all ? items : items.slice(0, PREVIEW);
  return (
    <div className="flex flex-col">
      {hiddenForm}
      <ul className="flex flex-col divide-y">
        {shown.map((i) => (
          <ItemRow key={i.id} item={i} slug={slug} dates={dates} run={run} readOnly={readOnly} />
        ))}
      </ul>
      {items.length > PREVIEW ? (
        <Button variant="link" size="sm" className="self-start px-0" onClick={() => setAll((a) => !a)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${items.length}`}
        </Button>
      ) : null}
    </div>
  );
}

export function FocusList({ slug, items }: { slug: string; items: { id: string; text: string; done: boolean }[] }) {
  const [addState, addAction] = useActionState<ActionResult, FormData>(focusAction, {});
  const [opState, opAction] = useActionState<ActionResult, FormData>(focusAction, {});
  const opForm = useRef<HTMLFormElement>(null);
  const addForm = useRef<HTMLFormElement>(null);
  const inputId = useId();
  useEffect(() => {
    if (addState.ok) addForm.current?.reset();
  }, [addState]);
  useEffect(() => {
    if (opState.error) toast.error(opState.error);
  }, [opState]);
  const run = (focusId: string, op: string) => {
    const f = opForm.current;
    if (!f) return;
    (f.elements.namedItem("focusId") as HTMLInputElement).value = focusId;
    (f.elements.namedItem("op") as HTMLInputElement).value = op;
    f.requestSubmit();
  };
  return (
    <div className="flex flex-col gap-3">
      <form ref={opForm} action={opAction} hidden>
        <WorkspaceField slug={slug} />
        <input type="hidden" name="focusId" />
        <input type="hidden" name="op" />
      </form>
      {items.length ? (
        <ul className="flex flex-col gap-1" aria-label="Your focus">
          {items.map((f, i) => (
            <li key={f.id} className="group flex items-center gap-2">
              <Checkbox id={`focus-${f.id}`} checked={f.done} onCheckedChange={(c) => run(f.id, c ? "done" : "undone")} />
              <label htmlFor={`focus-${f.id}`} className={cn("flex-1 text-sm", f.done && "text-muted-foreground line-through")}>
                {f.text}
              </label>
              <Button variant="ghost" size="icon-xs" aria-label={`Move "${f.text}" up`} disabled={i === 0} onClick={() => run(f.id, "up")}>
                <ArrowUpIcon />
              </Button>
              <Button variant="ghost" size="icon-xs" aria-label={`Move "${f.text}" down`} disabled={i === items.length - 1} onClick={() => run(f.id, "down")}>
                <ArrowDownIcon />
              </Button>
              <Button variant="ghost" size="icon-xs" aria-label={`Remove "${f.text}"`} onClick={() => run(f.id, "delete")}>
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Pick up to 7 things that matter today.</p>
      )}
      <form ref={addForm} action={addAction} className="flex items-start gap-2">
        <WorkspaceField slug={slug} />
        <input type="hidden" name="op" value="add" />
        <Field className="flex-1" data-invalid={addState.fieldErrors?.text ? true : undefined}>
          <FieldLabel htmlFor={inputId} className="sr-only">
            Add a focus item
          </FieldLabel>
          <Input id={inputId} name="text" placeholder="Add a focus item" maxLength={140} aria-invalid={addState.fieldErrors?.text ? true : undefined} />
          {addState.fieldErrors?.text ? <FieldError>{addState.fieldErrors.text}</FieldError> : null}
        </Field>
        <PendingButton variant="outline" size="icon" aria-label="Add focus item">
          <PlusIcon />
        </PendingButton>
      </form>
      <FormError error={addState.error} />
    </div>
  );
}
