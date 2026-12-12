import { LogOutIcon } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Wordmark } from "@/components/shell/wordmark";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { signOutAction } from "@/server/auth/actions";

/** Layout for signed-in pages outside a workspace: /app, /account, /admin. */
export default function SignedInLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4 sm:px-6">
          <Link href="/app" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Wordmark />
            <span className="sr-only"> workspaces</span>
          </Link>
          <nav aria-label="Account" className="ml-auto flex items-center gap-1">
            <Button asChild variant="ghost" size="sm">
              <Link href="/app">Workspaces</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/account">Account</Link>
            </Button>
            <ThemeToggle />
            <form action={signOutAction}>
              <Button type="submit" variant="ghost" size="sm">
                <LogOutIcon data-icon="inline-start" />
                Sign out
              </Button>
            </form>
          </nav>
        </div>
      </header>
      <main id="content" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        {children}
      </main>
      <Toaster position="bottom-right" />
    </div>
  );
}
