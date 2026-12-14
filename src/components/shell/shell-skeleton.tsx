import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the app shell; shown instantly while the session and workspace stream in (and the DB wakes). */
export function ShellSkeleton({ children }: { children?: ReactNode }) {
  return (
    <div className="flex min-h-svh" aria-busy="true" aria-label="Loading workspace">
      <div className="hidden w-[16rem] shrink-0 flex-col gap-4 border-r bg-sidebar p-3 md:flex">
        <Skeleton className="h-12 w-full" />
        <div className="flex flex-col gap-2 pt-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
        <Skeleton className="mt-auto h-12 w-full" />
      </div>
      <div className="flex flex-1 flex-col">
        <div className="flex h-14 items-center gap-3 border-b px-4">
          <Skeleton className="size-7" />
          <Skeleton className="h-8 w-72" />
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">{children ?? <PageSkeleton />}</div>
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-5 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    </div>
  );
}
