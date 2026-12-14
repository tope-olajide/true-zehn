"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { goalOpAction, type GoalFormState } from "@/server/goals/actions";

/** From an activity: link it to a goal you can update (FR-030, FR-043). */
export function LinkToGoal({ slug, activityId, goals }: { slug: string; activityId: string; goals: { id: string; title: string }[] }) {
  const [state, action] = useActionState<GoalFormState, FormData>(goalOpAction, {});
  const [goalId, setGoalId] = useState(goals[0]?.id ?? "");
  const router = useRouter();
  const last = useRef<GoalFormState | null>(null);
  const id = useId();
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Linked");
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value="link" />
      <input type="hidden" name="target" value={activityId} />
      <input type="hidden" name="goalId" value={goalId} />
      <Field className="min-w-48 flex-1">
        <FieldLabel htmlFor={id}>Link to a goal</FieldLabel>
        <NativeSelect id={id} value={goalId} onChange={(e) => setGoalId(e.target.value)}>
          {goals.map((g) => (
            <NativeSelectOption key={g.id} value={g.id}>
              {g.title}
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
