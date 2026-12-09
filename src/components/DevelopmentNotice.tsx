import { Link, useRouterState } from "@tanstack/react-router";

// The development notice belongs on public pages only: signed-in areas and the
// sign-in / password-reset screens keep their own focus.
const PRIVATE_PREFIXES = ["/admin", "/account", "/history", "/auth", "/reset-password"];

export function DevelopmentNotice() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  return (
    <p className="mx-auto mt-4 max-w-6xl rounded-2xl border-[3px] border-ink bg-sun px-4 py-3 text-sm font-semibold text-ink shadow-hard">
      VA-NAVIGATOR is still in development. Please report any issue in the{" "}
      <Link
        to="/feedback"
        className="underline decoration-[3px] underline-offset-4 hover:text-navy"
      >
        feedback tab
      </Link>{" "}
      - VaNav. Dev. Team
    </p>
  );
}
