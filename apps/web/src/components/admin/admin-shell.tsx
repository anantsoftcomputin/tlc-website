"use client";

import {
  Activity,
  BellRing,
  BriefcaseBusiness,
  Building2,
  CalendarCheck2,
  ChevronDown,
  CircleUserRound,
  Command,
  ContactRound,
  CreditCard,
  ExternalLink,
  FileClock,
  FileText,
  Gauge,
  Globe2,
  Inbox,
  Landmark,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MessagesSquare,
  Menu,
  LibraryBig,
  MapPinned,
  PanelLeftClose,
  PanelLeftOpen,
  PlaneTakeoff,
  Plus,
  Search,
  Send,
  Settings2,
  Sparkles,
  X,
  Target,
  FlaskConical,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { signOut } from "firebase/auth";
import { dashboardPath } from "@tlc/shared";
import { hasPermission } from "@/lib/auth/roles";
import type { AdminUser } from "@/lib/auth/session";
import { Logo } from "@/components/logo";
import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase/client";

const navGroups = [
  {
    label: "Overview",
    items: [
      { label: "My dashboard", href: "/admin", icon: LayoutDashboard },
      {
        label: "Alerts",
        href: "/admin/alerts",
        icon: BellRing,
        permission: "crm:read" as const,
      },
      {
        label: "Performance",
        href: "/admin/management",
        icon: Gauge,
        permission: "business:read" as const,
      },
    ],
  },
  {
    label: "Sales",
    items: [
      {
        label: "Inquiry inbox",
        href: "/admin/inquiries",
        icon: Inbox,
        permission: "leads:read" as const,
      },
      {
        label: "Communications",
        href: "/admin/communications",
        icon: Send,
        permission: "crm:read" as const,
      },
      {
        label: "Conversations",
        href: "/admin/conversations",
        icon: MessagesSquare,
        permission: "crm:read" as const,
      },
      {
        label: "Lead pipeline",
        href: "/admin/crm",
        icon: BriefcaseBusiness,
        permission: "leads:read" as const,
      },
      {
        label: "Customers",
        href: "/admin/customers",
        icon: ContactRound,
        permission: "crm:read" as const,
      },
      {
        label: "Quotes",
        href: "/admin/quotes",
        icon: FileText,
        permission: "quotes:read" as const,
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        label: "Dispatch queue",
        href: "/admin/dispatch",
        icon: Inbox,
        permission: "users:manage" as const,
      },
      {
        label: "Client support",
        href: "/admin/support",
        icon: MessagesSquare,
        permission: "crm:write" as const,
      },
      {
        label: "Bookings",
        href: "/admin/bookings",
        icon: CalendarCheck2,
        permission: "quotes:read" as const,
      },
      {
        label: "Live inventory",
        href: "/admin/inventory",
        icon: PlaneTakeoff,
        permission: "quotes:write" as const,
      },
    ],
  },
  {
    label: "Website content",
    items: [
      {
        label: "Travel catalogue",
        href: "/admin/content",
        icon: LibraryBig,
        permission: "content:read" as const,
      },
      {
        label: "Destinations",
        href: "/admin/content/destinations",
        icon: MapPinned,
        permission: "content:read" as const,
      },
      {
        label: "Hotels & resorts",
        href: "/admin/content/hotels",
        icon: Building2,
        permission: "content:read" as const,
      },
      {
        label: "Tours & packages",
        href: "/admin/content/trips",
        icon: FileText,
        permission: "content:read" as const,
      },
      {
        label: "Supplier catalogue",
        href: "/admin/content/suppliers",
        icon: Building2,
        permission: "content:write" as const,
      },
    ],
  },
  {
    label: "Growth intelligence",
    items: [
      {
        label: "Marketing cockpit",
        href: "/admin/marketing",
        icon: Megaphone,
        permission: "marketing:read" as const,
      },
      {
        label: "Offers",
        href: "/admin/marketing/offers",
        icon: Sparkles,
        permission: "marketing:read" as const,
      },
      {
        label: "Propensity explorer",
        href: "/admin/marketing/propensity",
        icon: Target,
        permission: "marketing:read" as const,
      },
      {
        label: "Campaigns",
        href: "/admin/marketing/campaigns",
        icon: Send,
        permission: "marketing:read" as const,
      },
      {
        label: "Model health",
        href: "/admin/marketing/models",
        icon: FlaskConical,
        permission: "marketing:read" as const,
      },
    ],
  },
  {
    label: "Finance",
    items: [
      {
        label: "Payments",
        href: "/admin/payments",
        icon: CreditCard,
        permission: "finance:read" as const,
      },
      {
        label: "Finance desk",
        href: "/admin/finance",
        icon: Landmark,
        permission: "finance:read" as const,
      },
    ],
  },
  {
    label: "Control",
    items: [
      {
        label: "Team & access",
        href: "/admin/team",
        icon: ContactRound,
        permission: "users:manage" as const,
      },
      {
        label: "Audit trail",
        href: "/admin/audit",
        icon: FileClock,
        permission: "audit:read" as const,
      },
      {
        label: "Personal travel pricing",
        href: "/admin/settings/personalization",
        icon: Settings2,
        permission: "personalization:manage" as const,
      },
      {
        label: "Lead settings",
        href: "/admin/settings/leads",
        icon: Settings2,
        permission: "users:manage" as const,
      },
      {
        label: "Tara persona",
        href: "/admin/settings/persona",
        icon: Sparkles,
        permission: "settings:manage" as const,
      },
    ],
  },
];

const routeNames: Record<string, string> = {
  admin: "My dashboard",
  owner: "Business dashboard",
  employee: "My workspace",
  team: "Team & access",
  support: "Client support",
  dispatch: "Dispatch queue",
  inquiries: "Inquiry inbox",
  conversations: "Conversation inbox",
  crm: "Lead pipeline",
  customers: "Customers",
  quotes: "Quotes",
  bookings: "Bookings",
  inventory: "Live inventory",
  payments: "Payments",
  finance: "Finance desk",
  management: "Performance",
  alerts: "Alerts",
  audit: "Audit trail",
  settings: "Settings",
  content: "Travel catalogue",
  marketing: "Marketing cockpit",
};

export function AdminShell({
  user,
  children,
}: {
  user: AdminUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const commandRef = useRef<HTMLElement>(null);
  const [smallScreen, setSmallScreen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const [navigating, startNavigation] = useTransition();
  const [destination, setDestination] = useState("");
  function menuLink(href: string) {
    return {
      href,
      onFocus: () => router.prefetch(href),
      onMouseEnter: () => router.prefetch(href),
      onNavigate: (event: { preventDefault(): void }) => {
        event.preventDefault();
        setMobileOpen(false);
        setCommandOpen(false);
        setQuickOpen(false);
        setProfileOpen(false);
        if (window.location.pathname + window.location.search === href) return;
        setDestination(href);
        startNavigation(() => router.push(href));
      },
    };
  }
  const visibleGroups = useMemo(
    () =>
      navGroups
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) =>
              !item.permission || hasPermission(user.role, item.permission),
          ).map(item => item.href === "/admin" ? { ...item, href: dashboardPath(user.role) } : item),
        }))
        .filter((group) => group.items.length),
    [user.role],
  );
  const searchableItems = visibleGroups.flatMap((group) =>
    group.items.map((item) => ({ ...item, group: group.label })),
  );
  const matches = searchableItems.filter((item) =>
    `${item.label} ${item.group}`.toLowerCase().includes(query.toLowerCase()),
  );
  const parts = pathname.split("/").filter(Boolean);
  const currentItem = searchableItems.filter(item => pathname === item.href || pathname.startsWith(item.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const currentTitle = currentItem?.label || routeNames[parts[1] || "admin"] || "TLC Operations";
  const nextTitle = searchableItems.find(item => item.href === destination)?.label || "workspace";

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const update = () => setSmallScreen(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const target = commandOpen
      ? commandRef.current
      : smallScreen && mobileOpen
        ? sidebarRef.current
        : null;
    if (!target) return;
    const previous = document.activeElement as HTMLElement | null;
    const controls = () =>
      [
        ...target.querySelectorAll<HTMLElement>(
          "a[href], button:not([disabled]), input",
        ),
      ].filter((element) => element.getClientRects().length > 0);
    requestAnimationFrame(() => controls()[0]?.focus());
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = controls();
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, [commandOpen, mobileOpen, smallScreen]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest(".admin-profile")) setProfileOpen(false);
      if (!event.target.closest(".admin-quick")) setQuickOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  useEffect(() => {
    if (window.localStorage.getItem("tlc-admin-collapsed") === "true")
      setCollapsed(true);
    function keyboard(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setMobileOpen(false);
        setProfileOpen(false);
        setQuickOpen(false);
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);
  useEffect(() => {
    setMobileOpen(false);
    setCommandOpen(false);
    setQuery("");
    if (!window.location.hash) mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);
  useEffect(() => {
    if (commandOpen) requestAnimationFrame(() => searchRef.current?.focus());
  }, [commandOpen]);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem("tlc-admin-collapsed", String(next));
  }
  async function logout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    window.dispatchEvent(new Event("tlc-session-ended"));
    if (isFirebaseConfigured) await signOut(getFirebaseAuth());
    router.replace("/login");
    router.refresh();
  }

  return (
    <div
      className={`admin-shell${collapsed ? " is-collapsed" : ""}${mobileOpen ? " mobile-open" : ""}`}
    >
      <button
        className="admin-mobile-scrim"
        aria-label="Close navigation"
        onClick={() => setMobileOpen(false)}
      />
      <aside
        ref={sidebarRef}
        id="operations-navigation"
        className="admin-sidebar"
        inert={commandOpen || (smallScreen && !mobileOpen)}
        role={smallScreen && mobileOpen ? "dialog" : undefined}
        aria-modal={smallScreen && mobileOpen ? true : undefined}
        aria-label="Workspace navigation"
      >
        <div className="admin-brand">
          <Logo />
          <div>
            <b>TLC OS</b>
            <span>Travel operations</span>
          </div>
          <button
            className="admin-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X />
          </button>
        </div>
        <nav aria-label="Admin navigation">
          {visibleGroups.map((group) => (
            <section key={group.label}>
              <p>{group.label}</p>
              {group.items.map(({ label, href, icon: Icon }) => {
                const active = currentItem?.href === href;
                return (
                  <Link
                    className={(navigating ? destination === href : active) ? "active" : ""}
                    key={href}
                    {...menuLink(href)}
                    title={label}
                    aria-label={label}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </section>
          ))}
        </nav>
        <div className="admin-sidebar-foot">
          <a href="/" target="_blank" rel="noreferrer">
            <Globe2 />
            <span>View website</span>
            <ExternalLink />
          </a>
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            <span>Collapse menu</span>
          </button>
        </div>
      </aside>
      <div
        className="admin-workspace"
        inert={commandOpen || (smallScreen && mobileOpen)}
      >
        <header className="admin-topbar">
          <div className="admin-topbar-context">
            <button
              className="admin-menu-trigger"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
              aria-controls="operations-navigation"
            >
              <Menu />
            </button>
            <div>
              <small>Workspace</small>
              <b>{navigating ? nextTitle : currentTitle}</b>
            </div>
          </div>
          <button
            className="admin-command-trigger"
            onClick={() => setCommandOpen(true)}
          >
            <Search />
            <span>Search workspace or jump to…</span>
            <kbd>
              <Command />K
            </kbd>
          </button>
          <div className="admin-topbar-actions">
            {(hasPermission(user.role, "crm:write") ||
              hasPermission(user.role, "quotes:write") ||
              hasPermission(user.role, "content:write")) && (
              <div className="admin-quick">
                <button
                  className="admin-quick-trigger"
                  onClick={() => setQuickOpen(!quickOpen)}
                  aria-expanded={quickOpen}
                  aria-label="Create a new item"
                >
                  <Plus />
                  <span>Create</span>
                </button>
                {quickOpen && (
                  <div className="admin-quick-menu">
                    {hasPermission(user.role, "crm:write") && (
                      <Link {...menuLink("/admin/crm/new")}>
                        <BriefcaseBusiness />
                        <span>
                          <b>New lead</b>
                          <small>Capture an opportunity</small>
                        </span>
                      </Link>
                    )}
                    {hasPermission(user.role, "quotes:write") && (
                      <Link {...menuLink("/admin/quotes/new")}>
                        <FileText />
                        <span>
                          <b>Build quote</b>
                          <small>Create an itinerary</small>
                        </span>
                      </Link>
                    )}
                    {hasPermission(user.role, "quotes:write") && (
                      <Link {...menuLink("/admin/inventory")}>
                        <PlaneTakeoff />
                        <span>
                          <b>Search inventory</b>
                          <small>Flights and hotels</small>
                        </span>
                      </Link>
                    )}
                    {hasPermission(user.role, "content:write") && (
                      <Link {...menuLink("/admin/content/trips/new")}>
                        <LibraryBig />
                        <span>
                          <b>New package</b>
                          <small>Publish a website tour</small>
                        </span>
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
            {hasPermission(user.role, "crm:read") && (
              <Link
                className="admin-alert-shortcut"
                {...menuLink("/admin/alerts")}
                aria-label="Open alerts"
              >
                <BellRing />
                <i />
              </Link>
            )}
            <div className="admin-profile">
              <button
                onClick={() => setProfileOpen(!profileOpen)}
                aria-expanded={profileOpen}
                aria-label="Account menu"
              >
                <span>
                  {(user.name || user.email || "T").charAt(0).toUpperCase()}
                </span>
                <div>
                  <b>{user.name || user.email?.split("@")[0] || "TLC team"}</b>
                  <small>{user.role.replaceAll("_", " ")}</small>
                </div>
                <ChevronDown />
              </button>
              {profileOpen && (
                <div className="admin-profile-menu">
                  <div>
                    <CircleUserRound />
                    <span>
                      <b>{user.name || "TLC team"}</b>
                      <small>{user.email}</small>
                    </span>
                  </div>
                  <button onClick={logout}>
                    <LogOut />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {navigating && <div className="admin-navigation-status" role="status">Opening {nextTitle}…</div>}
        <main ref={mainRef} className="admin-main" aria-busy={navigating || undefined}>{children}</main>
      </div>
      {commandOpen && (
        <div
          className="admin-command-backdrop"
          role="presentation"
          onMouseDown={() => setCommandOpen(false)}
        >
          <section
            ref={commandRef}
            className="admin-command"
            role="dialog"
            aria-modal="true"
            aria-label="Search TLC Operations"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <Search />
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Where do you want to go?"
              />
              <button onClick={() => setCommandOpen(false)}>ESC</button>
            </header>
            <div>
              <p>{query ? "Search results" : "Quick navigation"}</p>
              {matches.map(({ label, href, icon: Icon, group }) => (
                <Link key={href} {...menuLink(href)}>
                  <span>
                    <Icon />
                  </span>
                  <div>
                    <b>{label}</b>
                    <small>{group}</small>
                  </div>
                  <kbd>↵</kbd>
                </Link>
              ))}
              {!matches.length && (
                <div className="admin-command-empty">
                  <Activity />
                  <b>No matching workspace</b>
                  <span>Try “customer”, “booking”, or “finance”.</span>
                </div>
              )}
            </div>
            <footer>
              <span>Type to filter workspaces</span>
              <span>
                <kbd>esc</kbd> Close
              </span>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
