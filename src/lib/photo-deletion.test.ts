import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteOwnPhoto } from "@/lib/photo-deletion";

const mocks = vi.hoisted(() => ({
  db: { media: { findUnique: vi.fn(), deleteMany: vi.fn() } },
  getCurrentGuest: vi.fn(),
  send: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ env: { S3_BUCKET: "media" } }));
vi.mock("@/lib/db", () => ({ db: mocks.db }));
vi.mock("@/lib/guest-session", () => ({
  getCurrentGuest: mocks.getCurrentGuest,
}));
vi.mock("@/lib/storage", () => ({ s3: { send: mocks.send } }));

const keys = {
  originalKey: "events/event-1/originals/abc",
  displayKey: "events/event-1/display/media-1.webp",
  thumbnailKey: "events/event-1/thumbnails/media-1.webp",
};

function media(overrides: Record<string, unknown> = {}) {
  mocks.db.media.findUnique.mockResolvedValue({
    id: "media-1",
    eventId: "event-1",
    guestId: "guest-1",
    status: "PUBLISHED",
    ...keys,
    ...overrides,
  });
}

/** The keys the bucket was asked to delete. */
function deletedKeys() {
  return mocks.send.mock.calls
    .map(([command]) => command)
    .filter((command) => command instanceof DeleteObjectCommand)
    .map((command) => command.input.Key);
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.getCurrentGuest.mockResolvedValue({ id: "guest-1" });
  mocks.db.media.deleteMany.mockResolvedValue({ count: 1 });
  mocks.send.mockResolvedValue({});
  media();
});

describe("deleteOwnPhoto", () => {
  it("deletes the row and every file, the original included", async () => {
    expect(await deleteOwnPhoto("media-1")).toEqual({ deleted: true });

    expect(mocks.db.media.deleteMany).toHaveBeenCalledWith({
      where: {
        id: "media-1",
        guestId: "guest-1",
        status: { in: expect.arrayContaining(["PUBLISHED", "FAILED"]) },
      },
    });
    expect(deletedKeys().sort()).toEqual(Object.values(keys).sort());
  });

  // A photo the worker couldn't read has no versions: only its original is left.
  it("deletes a failed photo, which only has its original", async () => {
    media({ status: "FAILED", displayKey: null, thumbnailKey: null });

    expect(await deleteOwnPhoto("media-1")).toEqual({ deleted: true });
    expect(deletedKeys()).toEqual([keys.originalKey]);
  });

  it("refuses someone else's photo as if it didn't exist", async () => {
    mocks.getCurrentGuest.mockResolvedValue({ id: "guest-2" });

    expect(await deleteOwnPhoto("media-1")).toEqual({ error: "not-found" });
    expect(mocks.db.media.deleteMany).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("refuses a browser that hasn't joined the event", async () => {
    mocks.getCurrentGuest.mockResolvedValue(null);

    expect(await deleteOwnPhoto("media-1")).toEqual({ error: "unauthorized" });
    expect(mocks.getCurrentGuest).toHaveBeenCalledWith("event-1");
    expect(mocks.db.media.deleteMany).not.toHaveBeenCalled();
  });

  it("answers not-found for a photo that is already gone", async () => {
    mocks.db.media.findUnique.mockResolvedValue(null);

    expect(await deleteOwnPhoto("media-1")).toEqual({ error: "not-found" });
  });

  // The worker would write its versions after the delete, leaving files nobody points to.
  it.each(["UPLOADING", "PROCESSING"])(
    "waits while the photo is %s",
    async (status) => {
      media({ status });

      expect(await deleteOwnPhoto("media-1")).toEqual({ error: "busy" });
      expect(mocks.db.media.deleteMany).not.toHaveBeenCalled();
      expect(mocks.send).not.toHaveBeenCalled();
    },
  );

  // A double tap, or another tab: only the first delete removes the files.
  it("leaves the files alone when another request deleted the row first", async () => {
    mocks.db.media.deleteMany.mockResolvedValue({ count: 0 });

    expect(await deleteOwnPhoto("media-1")).toEqual({ error: "not-found" });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("still deletes the photo when the storage fails", async () => {
    mocks.send.mockRejectedValueOnce(new Error("storage down"));

    expect(await deleteOwnPhoto("media-1")).toEqual({ deleted: true });
    expect(deletedKeys()).toHaveLength(3);
    expect(console.error).toHaveBeenCalledOnce();
  });
});
