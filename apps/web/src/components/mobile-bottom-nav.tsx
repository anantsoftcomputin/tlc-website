"use client";

import { Compass, Heart, House, Phone, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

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
    label: "Explore",
    href: "/destinations",
    icon: Compass,
    matches: ["/destinations", "/trips", "/holidays"],
  },
  {
    label: "Saved",
    href: "/saved",
    icon: Heart,
    matches: ["/saved"],
    saved: true,
  },
  { label: "Contact", href: "/contact", icon: Phone, matches: ["/contact"] },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const savedCount = useSyncExternalStore(
    subscribeToSavedTrips,
    getSavedCount,
    () => 0,
  );

  const nav = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    setCompact(false);
    if (!nav.current) return;
    const mobile = window.matchMedia("(max-width: 700px)");
    let collapsed = false;
    let anchor = window.scrollY;

    function reset() {
      anchor = window.scrollY;
      collapsed = false;
      setCompact(false);
    }

    function onScroll() {
      if (!mobile.matches) return;
      // Ignore rubber-band overscroll at either edge of the page.
      const bottom = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const y = Math.max(0, Math.min(window.scrollY, bottom));
      anchor = collapsed ? Math.max(anchor, y) : Math.min(anchor, y);
      const next = collapsed
        ? y > 24 && anchor - y < 10
        : y > 48 && y - anchor >= 20;
      if (next === collapsed) return;
      collapsed = next;
      anchor = y;
      setCompact(next);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    mobile.addEventListener("change", reset);
    return () => {
      window.removeEventListener("scroll", onScroll);
      mobile.removeEventListener("change", reset);
    };
  }, [pathname]);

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
      ref={nav}
      className="mobile-bottom-nav"
      data-compact={compact || undefined}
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
      </div>
    </nav>
  );
}

export { savedEvent };
