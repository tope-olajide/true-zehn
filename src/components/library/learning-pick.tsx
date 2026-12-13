"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { libraryOpAction, type LibState } from "@/server/library/actions";

/** Goal page: link a library item to this goal (FR-036, FR-043). */
export function LearningPick({ slug, goalId, items }: { slug: string; goalId: string; items: { id: string; title: string }[] }) {
  const [state, action] = useActionState<LibState, FormData>(libraryOpAction, {});
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const router = useRouter();
  const last = useRef<LibState | null>(null);
  const id = useId();
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Linked");
      router.refresh();
    } else if (state.error || state.fieldErrors?.goalId) toast.error(state.error ?? state.fieldErrors?.goalId ?? "Couldn't link.");
  }, [state, router]);
  if (!items.length) return <p className="text-xs text-muted-foreground">Nothing in the library to link yet. Shared goals can only link shared items.</p>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value="goal.link" />
      <input type="hidden" name="target" value={goalId} />
      <input type="hidden" name="itemId" value={itemId} />
      <Field className="min-w-48 flex-1">
        <FieldLabel htmlFor={id}>Link from the library</FieldLabel>
        <NativeSelect id={id} value={itemId} onChange={(e) => setItemId(e.target.value)}>
          {items.map((i) => (
            <NativeSelectOption key={i.id} value={i.id}>
              {i.title}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <PendingButton variant="outline" size="sm">
        Link
      </PendingButton>
    </form>
  );
}
