import { describe, expect, it } from "vitest";
import { isLoopbackUrl, qrPath, qrSvgFile, wifiQrText } from "@/lib/qr";

describe("isLoopbackUrl", () => {
  it("spots the addresses only this machine can open", () => {
    expect(isLoopbackUrl("http://localhost:3000/festa")).toBe(true);
    expect(isLoopbackUrl("http://127.0.0.1:3000/festa")).toBe(true);
    expect(isLoopbackUrl("http://[::1]:3000/festa")).toBe(true);
  });

  it("accepts the notebook's IP and public domains", () => {
    expect(isLoopbackUrl("http://192.168.0.10:3000/festa")).toBe(false);
    expect(isLoopbackUrl("https://fotos.example.com/festa")).toBe(false);
  });
});

describe("wifiQrText", () => {
  it("describes a network with a password as WPA", () => {
    expect(wifiQrText({ name: "Festa", password: "ana e bruno" })).toBe(
      "WIFI:S:Festa;T:WPA;P:ana e bruno;;",
    );
  });

  it("describes a network without a password as open", () => {
    expect(wifiQrText({ name: "Festa", password: "" })).toBe(
      "WIFI:S:Festa;T:nopass;;",
    );
  });

  it("escapes the characters the format uses", () => {
    expect(wifiQrText({ name: 'a;b,c:d"e\\f', password: "x;y" })).toBe(
      'WIFI:S:a\\;b\\,c\\:d\\"e\\\\f;T:WPA;P:x\\;y;;',
    );
  });
});

describe("qrPath", () => {
  it("draws one rectangle per run of dark modules, inside the code's size", () => {
    const { path, size } = qrPath("http://192.168.0.10:3000/festa");
    // Version 3 (29 modules) holds this URL at error correction M.
    expect(size).toBe(29);
    const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.map(([run]) => run).join("")).toBe(path);
    for (const [, x, y, length, back] of runs) {
      expect(back).toBe(length);
      expect(Number(x) + Number(length)).toBeLessThanOrEqual(size);
      expect(Number(y)).toBeLessThan(size);
    }
  });

  it("starts each corner's finder pattern with a run of seven modules", () => {
    const { path, size } = qrPath("festa");
    expect(path).toMatch(/^M0 0h7v1h-7z/);
    expect(path).toContain(`M${size - 7} 0h7v1h-7z`);
    expect(path).toContain(`M0 ${size - 1}h7v1h-7z`);
  });
});

describe("qrSvgFile", () => {
  it("is a standalone black-on-white SVG with a quiet zone", () => {
    const svg = qrSvgFile("festa");
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    expect(svg).toContain('viewBox="-4 -4 ');
    expect(svg).toContain('fill="#fff"');
    expect(svg).toContain('fill="#000"');
  });
});
