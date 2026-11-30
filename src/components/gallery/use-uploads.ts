"use client";

import AwsS3 from "@uppy/aws-s3";
import Uppy from "@uppy/core";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FilterId, UploadSource } from "@/lib/filters";
import { allowedPhotoTypes, maxPhotoBytes } from "@/lib/upload-limits";

export type Upload = {
  id: string;
  /** Null when this browser can't show the file. */
  previewUrl: string | null;
  /** Chosen before sending, and shown on the preview too. */
  filter: FilterId;
  percent: number;
  state: "uploading" | "failed" | "confirmed";
  /** Known once the server has registered the upload. */
  mediaId?: string;
};

/** What the guest chose for a batch of photos, before sending it. */
export type UploadChoice = {
  filter: FilterId;
  source: UploadSource;
  /** The same for every photo of the batch. Empty when the guest wrote none. */
  caption: string;
};

// Waits before each automatic new attempt: about five minutes in all, enough to outlast the
// Wi-Fi dropping at the party. After that, the guest decides.
const retryDelays = [2_000, 5_000, 10_000, 20_000, ...Array(9).fill(30_000)];

// When the Wi-Fi drops, a request may neither finish nor fail: the phone keeps waiting for a
// connection that is gone. Without progress for this long, the upload starts over from the parts
// the storage already has.
const stallMs = 20_000;
const stallCheckMs = 5_000;
// The app answers in well under a second, even at the peak of the load test.
const requestTimeoutMs = 15_000;

/** Whether this browser can show the file. Only Apple browsers decode HEIC. */
export const canPreview = (file: File) =>
  file.type !== "image/heic" && file.type !== "image/heif";

const postJson = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(requestTimeoutMs),
  });

/** Sends photos straight to the storage, in parts, resuming where a failure stopped. */
export function useUploads(slug: string) {
  const router = useRouter();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const uppyRef = useRef<Uppy | null>(null);
  // Attempts made so far for each upload.
  const attempts = useRef(new Map<string, number>());
  // New attempts waiting for their time, so they can go right away when the network comes back.
  const waiting = useRef(new Map<string, { timer: number; run: () => void }>());
  // Last time any upload moved: started, sent bytes or tried again.
  const lastActivity = useRef(0);
  const stallCheck = useRef<number | undefined>(undefined);
  // Object keys the storage already has in full, for uploads the app hasn't confirmed yet.
  const unconfirmed = useRef(new Map<string, string>());
  // Kept apart from Uppy's metadata, which it could send to the storage as unsigned headers.
  const choices = useRef(new Map<string, UploadChoice>());

  useEffect(() => {
    // The phone says it is back on a network: no reason to wait for the next attempt.
    const retryNow = () => {
      lastActivity.current = Date.now();
      for (const [id, { timer, run }] of waiting.current) {
        window.clearTimeout(timer);
        waiting.current.delete(id);
        run();
      }
    };
    window.addEventListener("online", retryNow);
    return () => {
      window.removeEventListener("online", retryNow);
      for (const { timer } of waiting.current.values()) {
        window.clearTimeout(timer);
      }
      waiting.current.clear();
      window.clearInterval(stallCheck.current);
      uppyRef.current?.destroy();
      uppyRef.current = null;
    };
  }, []);

  function update(id: string, changes: Partial<Upload>) {
    setUploads((current) =>
      current.map((upload) =>
        upload.id === id ? { ...upload, ...changes } : upload,
      ),
    );
  }

  /** Tries again after a while. When the attempts run out, the guest decides. */
  function retryLater(id: string, attempt: () => void) {
    const count = attempts.current.get(id) ?? 0;
    const delay = retryDelays[count];
    if (delay === undefined) {
      update(id, { state: "failed" });
      return;
    }
    attempts.current.set(id, count + 1);
    const run = () => {
      lastActivity.current = Date.now();
      if (uppyRef.current) attempt();
    };
    const timer = window.setTimeout(() => {
      waiting.current.delete(id);
      run();
    }, delay);
    waiting.current.set(id, { timer, run });
  }

  /** Pausing aborts the request that hung; resuming asks the storage which parts it already has. */
  function resume(uppy: Uppy, id: string) {
    if (uppy.getFile(id)?.isPaused) uppy.pauseResume(id);
  }

  /** Starts over the uploads that stopped moving without failing, counting it as an attempt. */
  function restartStalled(uppy: Uppy) {
    if (Date.now() - lastActivity.current < stallMs) return;
    const stalled = uppy
      .getFiles()
      .filter(
        (file) =>
          !file.progress.uploadComplete &&
          !file.error &&
          !file.isPaused &&
          !waiting.current.has(file.id),
      );
    // While one photo still moves, the others may just be waiting their turn.
    if (stalled.length === 0) return;
    lastActivity.current = Date.now();
    for (const file of stalled) {
      uppy.pauseResume(file.id);
      retryLater(file.id, () => resume(uppy, file.id));
    }
  }

  /** The storage has the file: asks the app to check it and process it. */
  async function confirm(id: string) {
    const key = unconfirmed.current.get(id);
    if (!key) return;

    try {
      const response = await postJson(`/api/events/${slug}/uploads/complete`, {
        key,
      });
      if (!response.ok) throw new Error(`Status ${response.status}`);
    } catch {
      retryLater(id, () => confirm(id));
      return;
    }

    unconfirmed.current.delete(id);
    uppyRef.current?.removeFile(id);
    update(id, { state: "confirmed", percent: 100 });
    router.refresh();
  }

  function getUppy() {
    if (uppyRef.current) return uppyRef.current;

    const uppy = new Uppy({
      autoProceed: true,
      restrictions: {
        maxFileSize: maxPhotoBytes,
        allowedFileTypes: allowedPhotoTypes,
      },
    });

    uppy.use(AwsS3, {
      shouldUseMultipart: true,
      limit: 3,
      // Stands in for the real key, which the server picks when the upload starts.
      generateObjectKey: (file) => file.id,
      signRequest: async (request) => {
        const isStart = request.method === "POST" && !("uploadId" in request);
        const file = isStart ? uppy.getFile(request.key) : undefined;
        const response = await postJson(`/api/events/${slug}/uploads/sign`, {
          ...request,
          file: file && {
            type: file.type,
            size: file.size,
            ...choices.current.get(file.id),
          },
        });
        if (!response.ok) throw new Error(`Status ${response.status}`);

        const signed = await response.json();
        if (file) update(file.id, { mediaId: signed.mediaId });
        return signed;
      },
    });

    uppy.on("upload-progress", (file, { bytesUploaded, bytesTotal }) => {
      lastActivity.current = Date.now();
      if (!file || !bytesTotal) return;
      update(file.id, {
        percent: Math.round((bytesUploaded / bytesTotal) * 100),
      });
    });
    uppy.on("upload-error", (file) => {
      if (!file) return;
      retryLater(file.id, () => uppy.retryUpload(file.id));
    });
    stallCheck.current = window.setInterval(
      () => restartStalled(uppy),
      stallCheckMs,
    );
    uppy.on("upload-success", (file, { body }) => {
      if (!file || typeof body?.key !== "string") return;
      unconfirmed.current.set(file.id, body.key);
      confirm(file.id);
    });

    uppyRef.current = uppy;
    return uppy;
  }

  /** Starts sending, with the filter chosen. Returns false if any of the files was refused. */
  function addFiles(files: File[], choice: UploadChoice) {
    const uppy = getUppy();
    lastActivity.current = Date.now();
    const added: Upload[] = [];
    let accepted = true;

    for (const file of files) {
      const isBeingSent = uppy
        .getFiles()
        .some(({ name, size }) => name === file.name && size === file.size);
      if (isBeingSent) continue;

      try {
        const id = uppy.addFile({
          name: file.name,
          type: file.type,
          data: file,
          source: "Local",
        });
        // In time: autoProceed only starts the upload on the next tick.
        choices.current.set(id, choice);
        added.push({
          id,
          previewUrl: canPreview(file) ? URL.createObjectURL(file) : null,
          filter: choice.filter,
          percent: 0,
          state: "uploading",
        });
      } catch {
        accepted = false;
      }
    }

    setUploads((current) => [...added, ...current]);
    return accepted;
  }

  /** A new round of attempts, asked for by the guest. */
  function retry(id: string) {
    const uppy = uppyRef.current;
    attempts.current.delete(id);
    lastActivity.current = Date.now();
    update(id, { state: "uploading" });
    if (unconfirmed.current.has(id)) confirm(id);
    else if (uppy?.getFile(id)?.isPaused) resume(uppy, id);
    else uppy?.retryUpload(id);
  }

  return { uploads, addFiles, retry };
}
