import { encode } from "uqr";

/** Whether an address only works on the machine that serves it, never on a guest's phone. */
export function isLoopbackUrl(url: string) {
  const { hostname } = new URL(url);
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

/** A Wi-Fi network for the QR Code that joins it. An empty password means an open network. */
export type WifiNetwork = { name: string; password: string };

// Characters with a meaning of their own in the WIFI: format, escaped with a backslash.
const escapeWifi = (value: string) => value.replace(/[\\;,:"]/g, "\\$&");

/**
 * The text of a QR Code that joins a Wi-Fi network: the phone's camera on iPhone and Android
 * offers to connect when it reads it. WPA covers WPA2 and WPA3 as well.
 */
export function wifiQrText({ name, password }: WifiNetwork) {
  const security = password ? `T:WPA;P:${escapeWifi(password)};` : "T:nopass;";
  return `WIFI:S:${escapeWifi(name)};${security};`;
}

/**
 * The dark modules of a QR Code as one SVG path, one unit per module, with no quiet zone. Each
 * run of dark modules in a row is one rectangle, which keeps the path short.
 * Error correction M survives a crease or a stain on a printed card.
 */
export function qrPath(text: string) {
  const { data, size } = encode(text, { ecc: "M", border: 0 });
  let path = "";
  data.forEach((row, y) => {
    let x = 0;
    while (x < size) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < size && row[x]) x += 1;
      const length = x - start;
      path += `M${start} ${y}h${length}v1h-${length}z`;
    }
  });
  return { path, size };
}

/** A standalone SVG file of a QR Code, black on white with the standard quiet zone. */
export function qrSvgFile(text: string) {
  const { path, size } = qrPath(text);
  const quietZone = 4;
  const side = size + quietZone * 2;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-quietZone} ${-quietZone} ${side} ${side}" shape-rendering="crispEdges">`,
    `<rect x="${-quietZone}" y="${-quietZone}" width="${side}" height="${side}" fill="#fff"/>`,
    `<path d="${path}" fill="#000"/>`,
    "</svg>",
  ].join("");
}
