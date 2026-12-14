"use server";

import { toActionError, type ActionResult } from "@/server/errors";
import { actorFromForm, refreshWorkspace, str } from "@/server/workspaces/action-helpers";
import { addCustomMetric, addMarker, deleteCustomMetric, deleteInsightView, deleteMarker, saveInsightView } from "./service";

export type InsightState = ActionResult & { message?: string };
const UUID = /^[0-9a-f-]{36}$/;
const id = (fd: FormData, k = "id") => (UUID.test(str(fd, k)) ? str(fd, k) : "");

/** Insights writes: experiment markers, saved views and custom metrics (FR-064, FR-104). */
export async function insightOpAction(_prev: InsightState, fd: FormData): Promise<InsightState> {
  try {
    const actor = await actorFromForm(fd);
    const op = str(fd, "op");
    let message: string;
    if (op === "marker.add") {
      await addMarker(actor, { title: str(fd, "title"), onDate: str(fd, "onDate"), note: str(fd, "note"), teamId: id(fd, "teamId") || null });
      message = "Marker added";
    } else if (op === "marker.delete") {
      await deleteMarker(actor, id(fd));
      message = "Marker removed";
    } else if (op === "view.save") {
      await saveInsightView(actor, str(fd, "name"), str(fd, "query"));
      message = "View saved";
    } else if (op === "view.delete") {
      await deleteInsightView(actor, id(fd));
      message = "View deleted";
    } else if (op === "metric.add") {
      await addCustomMetric(actor, { name: str(fd, "name"), kind: str(fd, "kind"), source: str(fd, "source"), projectId: id(fd, "projectId") || null, actorType: str(fd, "actorType"), visibility: str(fd, "visibility") });
      message = "Metric added";
    } else if (op === "metric.delete") {
      await deleteCustomMetric(actor, id(fd));
      message = "Metric removed";
    } else return { error: "Unknown action." };
    refreshWorkspace(actor.workspaceSlug);
    return { ok: true, message };
  } catch (e) {
    return toActionError(e);
  }
}
