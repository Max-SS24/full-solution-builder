import { describe, expect, it } from "vitest";
import { candidateHomepage, modelsAgree, pageHasAddress, pageHasPhone, pageText, streetKey } from "@/lib/website-lookup";

const official = { line1: "1702 E FRIERSON AVE", city: "TAMPA", zip5: "33610" };

describe("found-website rules", () => {
  it("matches the official phone in any format, including tel: links", () => {
    expect(pageHasPhone("Call (813) 445-3689 today", "813-445-3689")).toBe(true);
    expect(pageHasPhone(pageText('<a href="tel:+18134453689">Call</a>'), "813-445-3689")).toBe(true);
    expect(pageHasPhone("Call 813-445-3680", "813-445-3689")).toBe(false);
  });
  it("needs the same street number, street name and ZIP or city", () => {
    expect(streetKey("1702 E FRIERSON AVE")).toEqual(["1702", "frierson"]);
    expect(pageHasAddress("Office: 1702 East Frierson Avenue, Tampa, FL 33610", official)).toBe(true);
    expect(pageHasAddress("Office: 1720 Frierson Ave, Tampa FL", official)).toBe(false);
    expect(pageHasAddress("1702 Frierson Ave, Orlando FL 32801", official)).toBe(false);
  });
  it("accepts only HTTPS practice sites, never directories or social pages", () => {
    expect(candidateHomepage("https://aguilarcounseling.com/about")).toBe("https://aguilarcounseling.com/");
    expect(candidateHomepage("http://aguilarcounseling.com/")).toBeNull();
    expect(candidateHomepage("https://www.psychologytoday.com/us/therapists/x")).toBeNull();
    expect(candidateHomepage("https://facebook.com/clinic")).toBeNull();
  });
  it("saves a site only when every answering model confirms match, phone and address", () => {
    const yes = { model: "a", match: true, phone_found: true, address_found: true };
    expect(modelsAgree([yes, { ...yes, model: "b" }])).toBe(true);
    expect(modelsAgree([yes, { ...yes, model: "b", address_found: false }])).toBe(false);
    expect(modelsAgree([])).toBe(false);
  });
});
