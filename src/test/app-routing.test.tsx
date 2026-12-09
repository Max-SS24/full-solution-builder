import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock service boundaries only: keep the real route tree, guards, layouts,
// account hook and page components so a missing Outlet or wrong page fails.
const fixtures = vi.hoisted(() => ({
  user: { id: "00000000-0000-4000-8000-000000000001", email: "smoke@example.test" },
  signedIn: true,
  getUser: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  reopenCareSearch: vi.fn(),
  navigate: vi.fn(),
  savedPrefs: {} as Record<string, string | number | null>,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: fixtures.getUser,
      resetPasswordForEmail: fixtures.resetPasswordForEmail,
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc: fixtures.rpc,
    from: fixtures.from,
  },
}));

vi.mock("@/lib/mfa.functions", () => ({
  mfaStatus: vi.fn(async () => ({ enabled: false, cleared: true })),
  recoveryStatus: vi.fn(async () => ({ remaining: 0, lastUsedAt: null, needsFresh: false })),
  recoveryHistory: vi.fn(async () => ({ events: [] })),
  beginMfa: vi.fn(), completeMfa: vi.fn(), setEmailMfa: vi.fn(),
  createRecoveryCodes: vi.fn(), revokeRecoveryCodes: vi.fn(), redeemRecoveryCode: vi.fn(),
}));

vi.mock("@/lib/appointment-prep.functions", () => ({
  verifyPrepFacts: vi.fn(async () => ({ checks: [] })),
}));

vi.mock("@/lib/reopened-care.functions", () => ({
  reopenCareSearch: fixtures.reopenCareSearch,
  replaceSavedCare: vi.fn(),
}));

vi.mock("@/lib/navigator.functions", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/navigator.functions")>(),
  navigate: fixtures.navigate,
}));

import { routeTree } from "@/routeTree.gen";
import { A11Y_KEY, PREFS_BOOT_SCRIPT, type TextSize } from "@/lib/a11y-prefs";

// The root route renders a full <html> document, so mount into `document`
// itself (a <div> container can't hold <html>, which left it empty).
async function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  clients.push(queryClient);
  await router.load();
  render(<RouterProvider router={router} />, { container: document as unknown as HTMLElement });
  return router;
}

const clients: QueryClient[] = [];

beforeEach(() => {
  // jsdom has no layout engine; provide the browser observer API used by
  // real chart components without replacing those components.
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  localStorage.clear();
  sessionStorage.clear();
  fixtures.signedIn = true;
  fixtures.savedPrefs = {};
  fixtures.getUser.mockImplementation(async () => ({ data: { user: fixtures.signedIn ? fixtures.user : null }, error: null }));
  fixtures.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
  fixtures.reopenCareSearch.mockResolvedValue({
    messages: [{ role: "assistant", content: "Saved test conversation restored." }],
    variables: {}, results: [], shownIds: [],
  });
  fixtures.rpc.mockImplementation(async (name: string) => {
    if (name === "is_admin" || name === "claim_first_admin") return { data: true, error: null };
    if (name === "admin_analytics") return { data: {
      total_users: 1, active_users: 1, new_7d: 0, new_30d: 0,
      searches_total: 0, searches_7d: 0, users_with_prefs: 0,
      care_options: 0, care_options_review: 0, top_needs: [], top_locations: [],
      recovery_daily: [], reported_at: "2026-11-10T00:00:00Z",
      signups_period: 0, searches_period: 0, activity_daily: [],
    }, error: null };
    throw new Error(`Unexpected smoke-test RPC: ${name}`);
  });
  fixtures.from.mockImplementation((table: string) => {
    const rows: Record<string, unknown> = {
      user_preferences: { prefs: fixtures.savedPrefs }, search_history: [{
        id: "smoke-history", question: "Test search", reply: "Test answer", results: [],
        created_at: "2026-11-10T00:00:00Z",
      }],
      data_sources: [], api_settings: { id: 1, provider: "grok" },
      audit_log: [], community_check_history: [], link_checks: [],
    };
    if (!(table in rows)) throw new Error(`Unexpected smoke-test table: ${table}`);
    const result = Promise.resolve({ data: rows[table], error: null });
    const chain = Object.assign(result, {
      select: () => chain, order: () => chain, limit: () => chain,
      eq: () => chain, in: () => chain, gte: () => chain, range: () => chain,
      single: () => chain, maybeSingle: () => chain,
    });
    return chain;
  });
});

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pages = [
  { path: "/", id: "/", title: "Veteran Mental Health Care Finder | VA & Community Options" },
  { path: "/auth", id: "/auth", title: "Sign in | VA Navigator" },
  { path: "/reset-password", id: "/reset-password", title: "Set a new password | VA Navigator" },
  { path: "/questionnaire", id: "/questionnaire", title: "Veteran Care Questionnaire | VA Navigator" },
  { path: "/appointment-prep", id: "/appointment-prep", title: "VA Community Care Eligibility & Appointment Prep | VA Navigator" },
  { path: "/helpful-links", id: "/helpful-links", title: "Official VA Locators & Mental Health Forms | VA Navigator" },
  { path: "/security", id: "/security", title: "Data storage & security | VA Navigator" },
  { path: "/account", id: "/_authenticated/account", title: "My account | VA Navigator" },
  { path: "/history", id: "/_authenticated/history", title: "My search history | VA Navigator" },
  { path: "/admin", id: "/_authenticated/admin", title: "Admin | VA Navigator" },
  { path: "/accessibility", id: "/accessibility", title: "Accessibility statement | VA Navigator" },
  { path: "/privacy", id: "/privacy", title: "Privacy policy | VA Navigator" },
  { path: "/terms", id: "/terms", title: "Terms of use & disclaimers | VA Navigator" },
] as const;

type Page = (typeof pages)[number];

function primaryNavigation() {
  const navigation = screen.getAllByRole("navigation")[0];
  if (!navigation) throw new Error("Primary navigation is missing");
  return navigation;
}

async function expectDestination(router: Awaited<ReturnType<typeof renderAt>>, page: Page) {
  await waitFor(() => {
    expect(router.state.location.pathname).toBe(page.path);
    expect(router.state.status).toBe("idle");
    expect(router.state.matches.at(-1)?.routeId).toBe(page.id);
    expect(router.state.matches.every((match) => match.status === "success")).toBe(true);
    expect(document.title).toBe(page.title);
  });
  const main = screen.getByRole("main");
  expect(within(main).getByRole("heading", { level: 1 })).toBeVisible();
  expect(screen.getAllByRole("navigation")[0]).toBeVisible();
  expect(screen.getByRole("complementary", { name: "Veterans Crisis Line" })).toBeVisible();
  if (page.path === "/admin") {
    expect(await within(main).findByRole("button", { name: /Export summary/ })).toBeVisible();
  }
  if (page.path === "/account") {
    expect(await within(main).findByRole("button", { name: "Turn on sign-in codes" })).toBeVisible();
  }
  if (page.path === "/history") {
    expect(await within(main).findByRole("link", { name: "Reopen" })).toHaveAttribute("href", "/?h=smoke-history");
  }
  if (page.path === "/auth") expect(within(main).getByRole("textbox", { name: "Email" })).toBeVisible();
  if (page.path === "/questionnaire") expect(within(main).getAllByRole("group").length).toBeGreaterThan(0);
  if (page.path === "/appointment-prep") expect(await within(main).findAllByRole("note")).not.toHaveLength(0);
  expect(main).toBeInTheDocument();
}

const navigationPages = [
  { page: pages[3], name: "Quick questions" },
  { page: pages[4], name: "Appointment prep" },
  { page: pages[5], name: "Helpful links" },
  { page: pages[6], name: "Privacy & security" },
  { page: pages[7], name: "My account" },
  { page: pages[8], name: "History" },
  { page: pages[9], name: "Admin" },
] as const;

describe("Rendered link navigation", () => {
  it.each([["Accessibility", "/accessibility"], ["Privacy", "/privacy"], ["Terms & disclaimers", "/terms"]])("opens %s from the footer", async (name, path) => {
    const user = userEvent.setup();
    const router = await renderAt("/");
    await user.click(within(screen.getByRole("navigation", { name: "Legal" })).getByRole("link", { name }));
    const page = pages.find((p) => p.path === path);
    if (!page) throw new Error(`Missing page fixture for ${path}`);
    await expectDestination(router, page);
  });

  it("shows the development notice linked to feedback on public pages, and hides it in signed-in areas", async () => {
    const router = await renderAt("/helpful-links");
    await expectDestination(router, pages[5]);
    const notice = screen.getByText(/still in development/i);
    expect(within(notice).getByRole("link", { name: "feedback tab" })).toHaveAttribute("href", "/feedback");

    cleanup();
    for (const client of clients.splice(0)) client.clear();
    document.title = "";
    const admin = await renderAt("/admin");
    await expectDestination(admin, pages[9]);
    expect(screen.queryByText(/still in development/i)).not.toBeInTheDocument();
  });

  it("restores every signed-in destination when moving back and forward through link history", async () => {
    const user = userEvent.setup();
    const router = await renderAt("/");
    const journey = [pages[0], ...navigationPages.map(({ page }) => page)];
    for (const { page, name } of navigationPages) {
      await user.click(await within(primaryNavigation()).findByRole("link", { name }));
      await expectDestination(router, page);
    }
    for (const page of journey.slice(0, -1).reverse()) {
      await act(async () => { router.history.back(); });
      await expectDestination(router, page);
    }
    for (const page of journey.slice(1)) {
      await act(async () => { router.history.forward(); });
      await expectDestination(router, page);
    }
  });

  it.each(pages)("cold-loads $path again with a fresh router and query cache", async (page) => {
    const initial = await renderAt(page.path);
    await expectDestination(initial, page);
    const url = initial.state.location.href;
    cleanup();
    for (const client of clients.splice(0)) client.clear();
    document.title = "";
    const refreshed = await renderAt(url);
    expect(refreshed).not.toBe(initial);
    await expectDestination(refreshed, page);
  });

  it("visits signed-in pages through consecutive header links without remounting the app", async () => {
    const user = userEvent.setup();
    const router = await renderAt("/");
    await expectDestination(router, pages[0]);
    for (const { page, name } of navigationPages) {
      const link = await within(primaryNavigation()).findByRole("link", { name });
      expect(link).toHaveAttribute("href", page.path);
      await user.click(link);
      await expectDestination(router, page);
    }
    await user.click(screen.getByRole("link", { name: /^VA Navigator/ }));
    await expectDestination(router, pages[0]);
  });

  it("follows signed-out navigation to sign-in and back to the home page", async () => {
    fixtures.signedIn = false;
    const user = userEvent.setup();
    const router = await renderAt("/security");
    const link = await within(primaryNavigation()).findByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/auth");
    await user.click(link);
    await expectDestination(router, pages[1]);
    await user.click(screen.getByRole("link", { name: /^VA Navigator/ }));
    await expectDestination(router, pages[0]);
  });

  it.each([
    { name: "My search history", page: pages[8] },
    { name: "My account", page: pages[7] },
  ])("follows the privacy page's $name content link", async ({ name, page }) => {
    const user = userEvent.setup();
    const router = await renderAt("/security");
    const link = within(screen.getByRole("main")).getByRole("link", { name });
    expect(link).toHaveAttribute("href", page.path);
    await user.click(link);
    await expectDestination(router, page);
  });

  it("reopens a saved search through its real link and preserves its history parameter", async () => {
    const user = userEvent.setup();
    const router = await renderAt("/history");
    await expectDestination(router, pages[8]);
    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "Reopen" }));
    await expectDestination(router, pages[0]);
    expect(router.state.location.search).toMatchObject({ h: "smoke-history" });
    await waitFor(() => expect(fixtures.reopenCareSearch).toHaveBeenCalledWith({ data: { id: "smoke-history" } }));
    expect(await screen.findByText("Saved care options checked again. Availability, insurance and appointments still need confirmation with the provider.")).toBeVisible();
  });

  it("requests the email-only reset destination, renders it, and follows its app links", async () => {
    // Reset has no in-app entry link: the real Forgot password action sends
    // an email. Assert its actual destination instead of inventing a nav link.
    fixtures.signedIn = false;
    const user = userEvent.setup();
    await renderAt("/auth");
    await user.type(screen.getByRole("textbox", { name: "Email" }), "smoke@example.test");
    await user.click(screen.getByRole("button", { name: "Forgot password?" }));
    await waitFor(() => expect(fixtures.resetPasswordForEmail).toHaveBeenCalledWith(
      "smoke@example.test", { redirectTo: `${window.location.origin}/reset-password` },
    ));
    const options = fixtures.resetPasswordForEmail.mock.calls[0]?.[1] as { redirectTo: string } | undefined;
    if (!options) throw new Error("No password-reset email destination was provided");
    const destination = new URL(options.redirectTo);
    cleanup();
    const router = await renderAt(destination.pathname);
    await expectDestination(router, pages[2]);
    await user.click(within(primaryNavigation()).getByRole("link", { name: "Sign in" }));
    await expectDestination(router, pages[1]);
  });
});

// Accessible landmarks establish rendered content; route ID and leaf metadata
// distinguish it from the sign-in page, a fallback, or another valid page.
async function expectPageAnnouncement(router: Awaited<ReturnType<typeof renderAt>>, page: Page) {
  await expectDestination(router, page);
  const announcer = screen.getByTestId("route-announcer");
  expect(announcer).toHaveAttribute("role", "status");
  expect(announcer).toHaveAttribute("aria-live", "polite");
  expect(announcer).toHaveAttribute("aria-atomic", "true");
  const label = page.title.split("|")[0]?.trim();
  await waitFor(() => expect(announcer).toHaveTextContent(`${label} page loaded`));
  const heading = within(screen.getByRole("main")).getByRole("heading", { level: 1 });
  expect(heading).toHaveFocus();
  expect(heading).toHaveAttribute("tabindex", "-1");
}

describe("Screen-reader page changes across every content route", () => {
  it.each(pages)("announces and focuses $path on navigation, back, and forward", async (page) => {
    const origin = page.path === "/security" ? pages[5] : pages[6];
    const router = await renderAt(origin.path);
    await expectDestination(router, origin);
    // A cold load is read by the browser; do not announce it twice or steal focus.
    expect(screen.getByTestId("route-announcer")).toBeEmptyDOMElement();
    await act(async () => { await router.navigate({ to: page.path }); });
    await expectPageAnnouncement(router, page);
    await act(async () => { router.history.back(); });
    await expectPageAnnouncement(router, origin);
    await act(async () => { router.history.forward(); });
    await expectPageAnnouncement(router, page);
  });

  it.each(["/account", "/history", "/admin"])("announces the actual sign-in destination when %s is protected", async (path) => {
    fixtures.signedIn = false;
    const router = await renderAt("/security");
    await act(async () => { await router.navigate({ to: path }); });
    await expectPageAnnouncement(router, pages[1]);
  });
});

describe("App routing", () => {
  it.each(pages)("renders $path with its real page and shared navigation", async ({ path, id, title }) => {
    const router = await renderAt(path);
    const main = await screen.findByRole("main", {}, { timeout: 5000 });
    expect(within(main).getByRole("heading", { level: 1 })).toBeVisible();
    expect(screen.getByRole("complementary", { name: "Veterans Crisis Line" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Legal" })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(title));
    expect(router.state.location.pathname).toBe(path);
    expect(router.state.matches.at(-1)?.routeId).toBe(id);
    expect(router.state.matches.every((match) => match.status === "success")).toBe(true);

    // Wait for meaningful protected-page content, not just a heading while
    // access or data is still loading.
    if (path === "/admin") {
      expect(await within(main).findByRole("tab", { name: "Analytics", selected: true })).toBeVisible();
      expect(await within(main).findByRole("button", { name: /Export summary/ })).toBeVisible();
    }
    if (path === "/history") {
      expect(await within(main).findByRole("link", { name: "Reopen" })).toHaveAttribute("href", "/?h=smoke-history");
    }
    if (path === "/account") {
      expect(await within(main).findByRole("button", { name: "Turn on sign-in codes" })).toBeVisible();
      expect(within(main).getByRole("button", { name: "Sign out" })).toBeVisible();
    }
    if (path === "/auth") expect(within(main).getByRole("textbox", { name: "Email" })).toBeVisible();
    if (path === "/questionnaire") expect(within(main).getAllByRole("group").length).toBeGreaterThan(0);
    if (path === "/appointment-prep") expect(await within(main).findAllByRole("note")).not.toHaveLength(0);
    expect(main).toBeInTheDocument();
    expect(router.state.matches.every((match) => match.status === "success")).toBe(true);
  });

  it("covers every content route in the generated route tree", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const paths = Object.values(router.routesById)
      .filter((route) => route.id !== "__root__" && route.id !== "/_authenticated" && !route.fullPath.startsWith("/api/"))
      // The sitemap is an XML feed for crawlers, not a page with a heading.
      .filter((route) => route.fullPath !== "/sitemap.xml")
      .map((route) => route.fullPath).sort();
    // /feedback is covered by its own form tests; it isn't in the header-walk list.
    expect(paths).toEqual([...pages.map((page) => page.path), "/feedback"].sort());
  });

  it.each(["/account", "/history", "/admin"])("renders sign-in after a signed-out visit to %s", async (path) => {
    fixtures.signedIn = false;
    const router = await renderAt(path);
    const main = await screen.findByRole("main", {}, { timeout: 5000 });
    expect(within(main).getByRole("textbox", { name: "Email" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/auth");
    expect(router.state.matches.at(-1)?.routeId).toBe("/auth");
  });

  it("renders the not-found route", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await renderAt("/this-route-does-not-exist");
    expect(await screen.findByRole("heading", { level: 1, name: "404" }, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe("Turn-scoped different options", () => {
  it("excludes shown listings only for explicit different-options turns, not subsequent refinements", async () => {
    localStorage.setItem("van_private", "1");
    fixtures.reopenCareSearch.mockResolvedValueOnce({
      messages: [{ role: "assistant", content: "Saved conversation restored." }],
      variables: { need: "anxiety" }, results: [], shownIds: ["first-1", "first-2"],
    });
    fixtures.navigate.mockResolvedValue({
      reply: "Options ready.", crisis: false, medical: false, danger: null,
      variables: { need: "anxiety" }, results: [], readyToShow: true,
      needsMore: false, vaGuide: false, officialResources: [],
    });
    const user = userEvent.setup();
    await renderAt("/?h=smoke-history");
    await screen.findByText(/Saved care options checked again/);
    async function send(text: string) {
      await user.click(screen.getByRole("textbox", { name: "Describe your situation" }));
      await user.type(screen.getByRole("textbox", { name: "Tell us what's going on" }), `${text}{Enter}`);
      await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
      await user.keyboard("{Escape}");
    }
    await send("Show me different options");
    expect(fixtures.navigate.mock.calls.at(-1)?.[0].data.excludeIds).toEqual(["first-1", "first-2"]);
    await send("Actually, telehealth only");
    expect(fixtures.navigate.mock.calls.at(-1)?.[0].data.excludeIds).toEqual([]);
    await send("Actually, in-person in Atlanta");
    expect(fixtures.navigate.mock.calls.at(-1)?.[0].data.excludeIds).toEqual([]);
    await send("Find more options");
    expect(fixtures.navigate.mock.calls.at(-1)?.[0].data.excludeIds).toEqual(["first-1", "first-2"]);
  });
});

describe("Turn-scoped medical safety", () => {
  it("clears the 911 alert when a safe followup is sent, before the reply or results consent", async () => {
    localStorage.setItem("van_private", "1");
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const emergency = {
      reply: "Call 911 now.", crisis: true, medical: true, danger: null,
      variables: { need: "anxiety" }, results: [], readyToShow: false,
      needsMore: false, vaGuide: false, officialResources: [],
    };
    let finish: ((value: unknown) => void) | undefined;
    fixtures.navigate.mockResolvedValueOnce(emergency).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const user = userEvent.setup();
    await renderAt("/");
    await user.click(screen.getByRole("textbox", { name: "Describe your situation" }));
    await user.type(screen.getByRole("textbox", { name: "Tell us what's going on" }), "Right now I have chest tightness{Enter}");
    const alert = () => screen.queryAllByRole("alert").find((node) => node.textContent?.includes("This could be a medical emergency"));
    await waitFor(() => expect(alert()).toBeDefined());
    await user.click(screen.getByRole("textbox", { name: "Describe your situation" }));
    await user.type(screen.getByRole("textbox", { name: "Tell us what's going on" }), "The paramedics checked me. I am okay now and want anxiety counseling.{Enter}");
    expect(alert()).toBeUndefined();
    expect(fixtures.navigate).toHaveBeenCalledTimes(2);
    await act(async () => { finish?.({ ...emergency, reply: "We can continue.", crisis: false, medical: false, readyToShow: true }); });
    expect(alert()).toBeUndefined();
  });
});

describe("Mobile search continuity", () => {
  const variables = { location: "Atlanta, GA", need: "anxiety", care_format: "in-person", va_vs_community: "community" };
  const oldClinic = { id: "old-clinic", name: "Earlier clinic", kind: "Private practice", city: "Atlanta", state: "GA", needs: ["anxiety"], care_types: ["therapy"], formats: ["in-person"], payment: ["self-pay"], veteran_focus: true, phone: "404-297-1540, ext. 313737", source_url: "https://findtreatment.gov/locator", source_name: "FindTreatment.gov", verified: true, last_checked: "2026-12-04", distance_miles: 1.2 };
  const response = { reply: "Updated options ready.", crisis: false, medical: false, danger: null, variables, results: [{ ...oldClinic, id: "new-clinic", name: "Phone clinic", formats: ["phone"] }], readyToShow: true, needsMore: false, vaGuide: false, officialResources: [] };
  async function openOldSearch() {
    localStorage.setItem("van_private", "1");
    fixtures.reopenCareSearch.mockResolvedValueOnce({ messages: [{ role: "assistant", content: "Saved conversation restored." }], variables, results: [oldClinic], shownIds: [oldClinic.id] });
    const router = await renderAt("/?h=smoke-history");
    await screen.findByText(/Saved care options checked again/);
    await screen.findByRole("article");
    return router;
  }
  async function send(user: ReturnType<typeof userEvent.setup>, text: string) {
    await user.click(screen.getByRole("textbox", { name: "Describe your situation" }));
    await user.type(screen.getByRole("textbox", { name: "Tell us what's going on" }), `${text}{Enter}`);
  }
  it.each([true, false].flatMap((signedIn) => [
    "Show me different providers than this one",
    "Other options, not this one",
  ].map((text) => ({ signedIn, text }))))("searches instead of describing cleared results: signedIn=$signedIn, $text", async ({ signedIn, text }) => {
    fixtures.signedIn = signedIn;
    localStorage.setItem("van_private", "1");
    fixtures.navigate.mockResolvedValueOnce({ ...response, results: [oldClinic] }).mockResolvedValueOnce(response);
    const user = userEvent.setup();
    await renderAt("/");
    await send(user, "Find community anxiety care in Atlanta, GA");
    await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Show my results" }));
    expect(within(screen.getByRole("article")).getByRole("heading", { name: "Earlier clinic" })).toBeVisible();
    await send(user, text);
    await waitFor(() => expect(fixtures.navigate).toHaveBeenCalledTimes(2));
    expect(fixtures.navigate.mock.calls.at(-1)?.[0].data.excludeIds).toEqual(["old-clinic"]);
    await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Show my results" }));
    expect(within(screen.getByRole("article")).getByRole("heading", { name: "Phone clinic" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Earlier clinic" })).not.toBeInTheDocument();
  });
  it("withholds earlier options and their Care Card during a refinement and until fresh consent", async () => {
    let finish: ((value: unknown) => void) | undefined;
    fixtures.navigate.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const user = userEvent.setup();
    await openOldSearch();
    await send(user, "Actually, phone appointments only.");
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your care card" })).not.toBeInTheDocument();
    await act(async () => { finish?.({ ...response, variables: { ...variables, care_format: "phone" } }); });
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show my results" }));
    expect(within(screen.getByRole("article")).getByRole("heading", { name: "Phone clinic" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Earlier clinic" })).not.toBeInTheDocument();
    expect(document.activeElement?.id).toBe("care-options-heading");
  });
  it("clears shared printable care data so appointment prep cannot use an earlier search", async () => {
    fixtures.navigate.mockResolvedValueOnce({ ...response, variables: { ...variables, care_format: "phone" } });
    const user = userEvent.setup();
    const router = await openOldSearch();
    await send(user, "Actually, phone appointments only.");
    await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
    await user.keyboard("{Escape}");
    await act(async () => { await router.navigate({ to: "/appointment-prep" }); });
    expect(screen.getByRole("region", { name: "Your care card" })).not.toHaveTextContent("Earlier clinic");
  });
  it("preserves current results after a side question with unchanged criteria", async () => {
    fixtures.navigate.mockResolvedValueOnce({ ...response, results: [], readyToShow: false, reply: "You can ask the office about hours." });
    const user = userEvent.setup();
    await openOldSearch();
    await send(user, "What should I ask when I call?");
    await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
    expect(within(screen.getByRole("article")).getByRole("heading", { name: "Earlier clinic" })).toBeVisible();
  });
  it("offers an inline review of the actual account answers without changing them", async () => {
    fixtures.savedPrefs = { location: "Decatur, GA", va_facility: "decatur, ga" };
    const user = userEvent.setup();
    await renderAt("/");
    await user.click(await screen.findByText("Using your saved answers — review or change"));
    expect(screen.getByText("decatur, ga", { exact: true })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Change this search" }));
    expect(screen.getByRole("textbox", { name: "Tell us what's going on" })).toHaveValue("I'd like to change my search: ");
    expect(fixtures.savedPrefs).toEqual({ location: "Decatur, GA", va_facility: "decatur, ga" });
  });
});

describe("Weekly display preference persistence", () => {
  const combinations = [false, true].flatMap((contrast) =>
    (["normal", "large", "xlarge"] as TextSize[]).map((text) => ({ contrast, text })),
  );
  const labels = { normal: "Standard", large: "Large", xlarge: "Extra large" };

  it.each(combinations)("keeps contrast=$contrast and text=$text across every page, history and reload", async ({ contrast, text }) => {
    const user = userEvent.setup();
    const router = await renderAt("/");
    await expectDestination(router, pages[0]);
    await user.click(screen.getByRole("button", { name: "Display settings: contrast and text size" }));
    if (contrast) await user.click(screen.getByRole("switch", { name: "High contrast" }));
    await user.click(screen.getByRole("radio", { name: labels[text] }));
    await user.keyboard("{Escape}");

    const expectPreferences = () => {
      expect(document.documentElement.dataset["contrast"]).toBe(contrast ? "high" : "normal");
      expect(document.documentElement.dataset["text"]).toBe(text);
      expect(JSON.parse(localStorage.getItem(A11Y_KEY) ?? "null")).toEqual({ contrast, text, motion: false });
    };
    expectPreferences();
    for (const page of pages.slice(1)) {
      await act(async () => { await router.navigate({ to: page.path }); });
      await expectDestination(router, page);
      expectPreferences();
    }
    for (const page of pages.slice(0, -1).reverse()) {
      await act(async () => { router.history.back(); });
      await expectDestination(router, page);
      expectPreferences();
    }
    for (const page of pages.slice(1)) {
      await act(async () => { router.history.forward(); });
      await expectDestination(router, page);
      expectPreferences();
    }
    // A fresh document must restore saved settings before paint. jsdom doesn't
    // execute head scripts, so execute the exact production bootstrap explicitly.
    cleanup();
    for (const client of clients.splice(0)) client.clear();
    delete document.documentElement.dataset["contrast"];
    delete document.documentElement.dataset["text"];
    new Function("localStorage", "document", PREFS_BOOT_SCRIPT)(localStorage, document);
    expectPreferences();
    const refreshed = await renderAt("/terms");
    // React replaces <html> during this full-document remount; emulate the
    // head bootstrap on that new element as the browser does on a real reload.
    new Function("localStorage", "document", PREFS_BOOT_SCRIPT)(localStorage, document);
    await expectDestination(refreshed, pages[12]);
    await user.click(screen.getByRole("button", { name: "Display settings: contrast and text size" }));
    expect(screen.getByRole("switch", { name: "High contrast" })).toHaveAttribute("aria-checked", String(contrast));
    expect(screen.getByRole("radio", { name: labels[text] })).toHaveAttribute("aria-checked", "true");
    expectPreferences();
    await user.keyboard("{Escape}");
  }, 30000);
});
