"use client";

import { Trash2Icon } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import type { Dictionary } from "@/i18n/dictionaries/pt-BR";
import { filterCss } from "@/lib/filters";

type Props = {
  /** Kept after closing, so the dialog doesn't go blank while it fades out. */
  photo: {
    id: string;
    thumbnailUrl: string | null;
    filter: string | null;
    alt: string;
  } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the photo is gone from the server. */
  onDeleted: (id: string) => void;
  dict: Dictionary["gallery"]["deletePhoto"];
};

/** Asks before deleting one of the guest's own photos, since its original goes too. */
export function DeletePhotoDialog({
  photo,
  open,
  onOpenChange,
  onDeleted,
  dict,
}: Props) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!photo) return null;

  async function confirm(id: string) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/media/${id}`, { method: "DELETE" });
      // 404: already deleted, by a double tap or in another tab.
      if (!response.ok && response.status !== 404) {
        throw new Error(`Status ${response.status}`);
      }
      onDeleted(id);
      onOpenChange(false);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="sm:max-w-[400px]">
        <DialogHeader className="flex-row items-center gap-4">
          {photo.thumbnailUrl && (
            <div className="relative aspect-[3/4] w-16 shrink-0 overflow-hidden rounded-sm bg-muted">
              <Image
                src={photo.thumbnailUrl}
                alt={photo.alt}
                fill
                unoptimized
                style={{ filter: filterCss(photo.filter) }}
                className="object-cover"
              />
            </div>
          )}
          <div className="grid gap-2">
            <DialogTitle>{dict.title}</DialogTitle>
            <DialogDescription>{dict.description}</DialogDescription>
          </div>
        </DialogHeader>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {dict.failed}
          </p>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {dict.cancel}
          </DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => confirm(photo.id)}
          >
            {pending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Trash2Icon aria-hidden="true" data-icon="inline-start" />
            )}
            {dict.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
