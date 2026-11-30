import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { readCaptureDate } from "@/lib/capture-date";

/** The EXIF of a JPEG with these tags, as sharp hands it to the worker. */
async function exifWith(exif: Record<string, string>) {
  const photo = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#000" },
  })
    .jpeg()
    .withExif({ IFD0: { Make: "TestPhone" }, IFD2: exif })
    .toBuffer();
  return (await sharp(photo).metadata()).exif;
}

describe("readCaptureDate", () => {
  it("reads the date with the offset the phone wrote", async () => {
    const exif = await exifWith({
      DateTimeOriginal: "2026:11:25 19:49:17",
      OffsetTimeOriginal: "-03:00",
    });

    expect(readCaptureDate(exif)).toEqual(new Date("2026-11-25T22:49:17Z"));
  });

  it("reads the time in the server's zone when there is no offset", async () => {
    const exif = await exifWith({ DateTimeOriginal: "2026:11:25 19:49:17" });

    expect(readCaptureDate(exif)).toEqual(new Date(2026, 10, 25, 19, 49, 17));
  });

  it("falls back to the digitized date", async () => {
    const exif = await exifWith({ DateTimeDigitized: "2026:11:25 19:49:17" });

    expect(readCaptureDate(exif)).toEqual(new Date(2026, 10, 25, 19, 49, 17));
  });

  it.each([
    ["no EXIF", undefined],
    ["random bytes", Buffer.from("Exif\0\0not a tiff structure at all")],
  ])("gives null for %s", (_name, exif) => {
    expect(readCaptureDate(exif)).toBeNull();
  });

  it.each(["0000:00:00 00:00:00", "2026:02:31 10:00:00", "yesterday"])(
    "gives null for the date %s",
    async (value) => {
      expect(
        readCaptureDate(await exifWith({ DateTimeOriginal: value })),
      ).toBeNull();
    },
  );

  it("gives null when the EXIF has no date", async () => {
    expect(
      readCaptureDate(await exifWith({ ISOSpeedRatings: "100" })),
    ).toBeNull();
  });
});
