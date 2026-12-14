"use client";

import { PlusIcon } from "lucide-react";
import { openCapture } from "@/components/activity/capture-dialog";
import { Button } from "@/components/ui/button";

export function LogWorkButton() {
  return (
    <Button variant="outline" size="sm" onClick={() => openCapture()}>
      <PlusIcon data-icon="inline-start" />
      Log work
    </Button>
  );
}
