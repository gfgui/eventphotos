// EXIF tags, as numbered in the TIFF and EXIF standards.
const exifIfdPointer = 0x8769;
const dateTimeOriginal = 0x9003;
const dateTimeDigitized = 0x9004;
const offsetTimeOriginal = 0x9011;
const asciiType = 2;

const datePattern = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/;
const offsetPattern = /^[+-]\d{2}:\d{2}$/;

/** Reads the TIFF structure inside the EXIF, refusing anything that points outside it. */
function tiffReader(exif: Buffer) {
  const start = exif.toString("latin1", 0, 6) === "Exif\0\0" ? 6 : 0;
  const order = exif.toString("latin1", start, start + 2);
  if (order !== "II" && order !== "MM") return null;
  const little = order === "II";

  const inside = (offset: number, length: number) =>
    offset >= 0 && start + offset + length <= exif.length;
  const u16 = (offset: number) =>
    little
      ? exif.readUInt16LE(start + offset)
      : exif.readUInt16BE(start + offset);
  const u32 = (offset: number) =>
    little
      ? exif.readUInt32LE(start + offset)
      : exif.readUInt32BE(start + offset);

  /** The entries of the directory at this offset, by tag. */
  function directory(offset: number) {
    const entries = new Map<number, number>();
    if (!inside(offset, 2)) return entries;
    const count = u16(offset);
    for (let i = 0; i < count; i++) {
      const entry = offset + 2 + i * 12;
      if (!inside(entry, 12)) break;
      entries.set(u16(entry), entry);
    }
    return entries;
  }

  function text(entry: number | undefined) {
    if (entry === undefined || u16(entry + 2) !== asciiType) return null;
    const length = u32(entry + 4);
    // Values of up to four bytes are kept in the entry itself.
    const offset = length <= 4 ? entry + 8 : u32(entry + 8);
    if (!inside(offset, length)) return null;
    return exif
      .toString("latin1", start + offset, start + offset + length)
      .split("\0")[0]
      .trim();
  }

  return { u32, directory, text };
}

function toDate(value: string | null, offset: string | null) {
  const match = value && datePattern.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const fields = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  // Without the offset, which older phones don't write, the time is read in the server's zone.
  const date = new Date(
    offset && offsetPattern.test(offset) ? `${fields}${offset}` : fields,
  );
  // Rejects the zeroed dates some cameras write, and impossible ones such as February 31.
  const isReal =
    !Number.isNaN(date.getTime()) &&
    Number(year) >= 1900 &&
    Number(month) >= 1 &&
    Number(month) <= 12 &&
    new Date(Number(year), Number(month) - 1, Number(day)).getDate() ===
      Number(day);
  return isReal ? date : null;
}

/**
 * When the photo was taken, from its EXIF as sharp returns it. Null when the photo doesn't say,
 * as with the iPhone's own camera in the browser, which sends the photo without EXIF.
 */
export function readCaptureDate(exif: Buffer | undefined): Date | null {
  if (!exif || exif.length < 14) return null;
  try {
    const tiff = tiffReader(exif);
    if (!tiff) return null;

    const pointer = tiff.directory(tiff.u32(4)).get(exifIfdPointer);
    if (pointer === undefined) return null;
    const tags = tiff.directory(tiff.u32(pointer + 8));

    return toDate(
      tiff.text(tags.get(dateTimeOriginal)) ??
        tiff.text(tags.get(dateTimeDigitized)),
      tiff.text(tags.get(offsetTimeOriginal)),
    );
  } catch {
    // A broken EXIF only costs the date: the photo itself is still fine.
    return null;
  }
}
