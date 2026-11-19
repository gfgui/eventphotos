import { describe, expect, it, vi } from "vitest";
import { fixedLocale, guestUrl } from "@/lib/events";

// Neither function queries anything, but their module loads the database client.
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/env", () => ({
  env: { PUBLIC_URL: "http://192.168.0.10:3000" },
}));

describe("fixedLocale", () => {
  it("returns the language the hosts fixed", () => {
    expect(fixedLocale({ guestLocale: "en" })).toBe("en");
    expect(fixedLocale({ guestLocale: "pt-BR" })).toBe("pt-BR");
  });

  it("returns null when each guest's phone chooses", () => {
    expect(fixedLocale({ guestLocale: null })).toBeNull();
  });

  // A language removed from the app must not lock the event's pages.
  it("ignores a language the app doesn't have", () => {
    expect(fixedLocale({ guestLocale: "fr" })).toBeNull();
    expect(fixedLocale({ guestLocale: "" })).toBeNull();
  });
});

describe("guestUrl", () => {
  it("is the public address plus the slug, with no language", () => {
    expect(guestUrl({ slug: "casamento-ana-bruno" })).toBe(
      "http://192.168.0.10:3000/casamento-ana-bruno",
    );
  });
});
