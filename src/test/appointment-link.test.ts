import { describe, expect, it } from "vitest";
import { findAppointmentLink } from "@/lib/appointment-link";

describe("findAppointmentLink", () => {
  it("prefers the provider's own appointment page", () => {
    const html = `<a href="/contact">Contact</a><a href="/request-an-appointment">Request an Appointment</a>`;
    expect(findAppointmentLink(html, "https://clinic.org/")).toBe("https://clinic.org/request-an-appointment");
  });
  it("never uses a link on another website", () => {
    expect(findAppointmentLink(`<a href="https://bookingsite.com/clinic">Book an appointment</a>`, "https://clinic.org/")).toBeNull();
  });
  it("falls back to the contact page", () => {
    expect(findAppointmentLink(`<a href="https://www.clinic.org/contact-us">Contact us</a>`, "https://clinic.org/")).toBe("https://www.clinic.org/contact-us");
  });
  it("returns nothing when no such page is linked", () => {
    expect(findAppointmentLink(`<a href="/about">About</a><a href="tel:555">Call</a>`, "https://clinic.org/")).toBeNull();
  });
});
