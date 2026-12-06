import { afterEach, describe, expect, it, vi } from "vitest";
import { clearGeoCache, geocode, geocodeZip } from "./connectors.server";

const ok = (lat: string) => new Response(JSON.stringify([{ lat, lon: "-84" }]), { status: 200 });

describe("geocode cache", () => {
  afterEach(() => { vi.restoreAllMocks(); clearGeoCache(); });

  it("looks a place up once and reuses it, including concurrent lookups", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async () => ok("33.7"));
    const [a, b] = await Promise.all([geocode("Atlanta", "GA"), geocode("Atlanta", "GA")]);
    const c = await geocode("atlanta", "ga");
    expect(a).toEqual({ lat: "33.7", lon: "-84" });
    expect(b).toEqual(a); expect(c).toEqual(a);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("does not cache failed requests", async () => {
    const f = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(ok("33.8"));
    expect(await geocodeZip("30030")).toBeNull();
    expect(await geocodeZip("30030")).toEqual({ lat: "33.8", lon: "-84" });
    expect(f).toHaveBeenCalledTimes(2);
  });
});
