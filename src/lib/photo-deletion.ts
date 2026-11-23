import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import type { MediaStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getCurrentGuest } from "@/lib/guest-session";
import { s3 } from "@/lib/storage";

export type DeletePhotoResult =
  | { deleted: true }
  | { error: "not-found" | "unauthorized" | "busy" };

/**
 * A photo still uploading belongs to Uppy, which aborts it itself, and one being processed
 * belongs to the worker, which would write its versions after the delete. Both last seconds.
 */
const deletableStatuses: MediaStatus[] = [
  "PUBLISHED",
  "PENDING_APPROVAL",
  "HIDDEN",
  "FAILED",
];

async function deleteFile(key: string) {
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  } catch (error) {
    // The photo is already gone for everyone; only the file was left behind.
    console.error(`Could not delete the file ${key}`, error);
  }
}

/**
 * Deletes a photo of the guest signed in to its event (RF12): the row, its likes, and every file,
 * the original included. Allowed after the event closes too, since the photo is the guest's.
 */
export async function deleteOwnPhoto(
  mediaId: string,
): Promise<DeletePhotoResult> {
  const media = await db.media.findUnique({
    where: { id: mediaId },
    select: {
      id: true,
      eventId: true,
      guestId: true,
      status: true,
      originalKey: true,
      displayKey: true,
      thumbnailKey: true,
    },
  });
  if (!media) return { error: "not-found" };

  const guest = await getCurrentGuest(media.eventId);
  if (!guest) return { error: "unauthorized" };
  // Someone else's photo: answered as if it didn't exist, like a photo the guest can't see.
  if (media.guestId !== guest.id) return { error: "not-found" };
  if (!deletableStatuses.includes(media.status)) return { error: "busy" };

  // The likes go with the row. Checking the status again keeps a concurrent change out.
  const { count } = await db.media.deleteMany({
    where: {
      id: media.id,
      guestId: guest.id,
      status: { in: deletableStatuses },
    },
  });
  if (count === 0) return { error: "not-found" };

  const keys = [media.originalKey, media.displayKey, media.thumbnailKey];
  await Promise.all(
    keys.filter((key) => key !== null).map((key) => deleteFile(key)),
  );
  return { deleted: true };
}
