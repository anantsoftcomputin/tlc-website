"use client";

import { Search, Heart, House, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

const savedEvent = "tlc:saved-changed";

function subscribeToSavedTrips(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(savedEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(savedEvent, callback);
  };
}

function getSavedCount() {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem("tlc-saved") || "[]",
    );
    return Array.isArray(saved) ? saved.length : 0;
  } catch {
    return 0;
  }
}

type MobileNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  matches: string[];
  saved?: boolean;
};

const items: MobileNavItem[] = [
  { label: "Home", href: "/", icon: House, matches: ["/"] },
  {
    label: "Search",
    href: "/trips",
    icon: Search,
    matches: ["/trips"],
  },
  {
    label: "Saved",
    href: "/saved",
    icon: Heart,
    matches: ["/saved"],
    saved: true,
  },
];

export function MobileBottomNav({
  onOpenTara,
  taraReady,
  taraOpen,
}: {
  onOpenTara: () => void;
  taraReady: boolean;
  taraOpen: boolean;
}) {
  const pathname = usePathname();
  const savedCount = useSyncExternalStore(
    subscribeToSavedTrips,
    getSavedCount,
    () => 0,
  );

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/client") ||
    pathname.startsWith("/i/") ||
    pathname === "/login" ||
    pathname === "/plan-my-trip"
  )
    return null;

  return (
    <nav
      inert={taraOpen}
      className="mobile-bottom-nav"
      aria-label="Primary mobile navigation"
    >
      <div className="mobile-nav-dock travel-site-dock">
        {items.map(({ label, href, icon: Icon, matches, saved }) => {
          const active = matches.some((prefix) =>
            prefix === "/" ? pathname === "/" : pathname.startsWith(prefix),
          );
          return (
            <Link
              key={label}
              href={href}
              className={active ? "active" : undefined}
              aria-current={active ? "page" : undefined}
            >
              <span className="mobile-nav-icon">
                <Icon aria-hidden="true" />
                {saved && savedCount > 0 && (
                  <b aria-label={`${savedCount} saved trips`}>
                    {savedCount > 9 ? "9+" : savedCount}
                  </b>
                )}
              </span>
              <span className="mobile-nav-label">{label}</span>
            </Link>
          );
        })}
        <button
          id="mobile-tara-trigger"
          type="button"
          aria-label="Open TLC AI travel assistant"
          aria-haspopup="dialog"
          disabled={!taraReady}
          onClick={onOpenTara}
        >
          <span className="mobile-nav-icon">
            <Sparkles aria-hidden="true" />
          </span>
          <span className="mobile-nav-label">Tara</span>
        </button>
      </div>
    </nav>
  );
}

export { savedEvent };
