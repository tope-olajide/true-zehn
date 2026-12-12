/** Plain data passed from server layouts to client shell components (no functions or components). */
export type ShellUser = {
  id: string;
  name: string;
  username: string | null;
  isOwner: boolean;
  isJudge: boolean;
};

export type ShellWorkspace = {
  id: string;
  name: string;
  slug: string;
  role: import("@/server/db/schema/workspace").WorkspaceRole;
  isDemo: boolean;
};
