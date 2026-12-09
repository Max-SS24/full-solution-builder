import { describe, expect, it } from "vitest";
import { braveResultUrls, candidateHomepage } from "@/lib/website-lookup";

describe("braveResultUrls", () => {
  it("keeps result pages, drops images, and directories never become candidates", () => {
    const html = `url:"https://www.smithcounseling.com/contact" url:"https://www.vitals.com/doctors/x.html" url:"https://img.webmd.com/a.png"`;
    const urls = braveResultUrls(html);
    expect(urls).not.toContain("https://img.webmd.com/a.png");
    expect(urls.map(candidateHomepage).filter(Boolean)).toEqual(["https://www.smithcounseling.com/"]);
  });
});
