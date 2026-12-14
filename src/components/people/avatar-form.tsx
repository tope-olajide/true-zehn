"use client";

import { ImageUpIcon, Trash2Icon } from "lucide-react";
import { useActionState, useId, useRef, useState } from "react";
import { FormError, PendingButton, useResultToast, WorkspaceField } from "@/components/shared/form-bits";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/server/errors";
import { avatarAction } from "@/server/members/actions";

const MAX = 1024 * 1024;

export function AvatarForm({ slug, name, avatarKey }: { slug: string; name: string; avatarKey: string | null }) {
  const [state, action] = useActionState<ActionResult, FormData>(avatarAction, {});
  useResultToast(state, "Photo updated");
  const [clientError, setClientError] = useState<string>();
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();
  const error = clientError ?? state.fieldErrors?.avatar;

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <MemberAvatar name={name} avatarKey={avatarKey} size="xl" />
      <div className="flex flex-1 flex-col gap-3">
        <form ref={formRef} action={action} className="flex flex-col gap-3">
          <WorkspaceField slug={slug} />
          <FormError error={state.error} />
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={id}>Profile photo</FieldLabel>
            <Input
              id={id}
              name="avatar"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              aria-invalid={error ? true : undefined}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                setClientError(f && f.size > MAX ? "Use an image of 1 MB or less." : undefined);
              }}
            />
            <FieldDescription>PNG, JPEG, WebP or GIF, up to 1 MB. Square images look best.</FieldDescription>
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
          <PendingButton variant="outline" size="sm" className="self-start" disabled={Boolean(clientError)} pendingLabel="Uploading…">
            <ImageUpIcon data-icon="inline-start" />
            Upload photo
          </PendingButton>
        </form>
        {avatarKey ? (
          <form action={action}>
            <WorkspaceField slug={slug} />
            <input type="hidden" name="op" value="remove" />
            <PendingButton variant="ghost" size="sm" pendingLabel="Removing…">
              <Trash2Icon data-icon="inline-start" />
              Remove photo
            </PendingButton>
          </form>
        ) : null}
      </div>
    </div>
  );
}
