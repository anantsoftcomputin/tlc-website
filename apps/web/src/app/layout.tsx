import type { Metadata, Viewport } from "next";
import { Fraunces, Manrope } from "next/font/google";
import "./globals.css";
import "./dashboard.css";
import "./premium.css";
import "./relationship-workspace.css";
import "./journey-document.css";
import "./planner-refinements.css";
import "./travel-planning.css";
import "./liquid-travel.css";
import "./itinerary-reader.css";
import "./alpine-theme.css";
import "./tara-design.css";
import { TravelNotebookProvider } from "@/components/notes/travel-notebook";
import { TravelPwa } from "@/components/travel-pwa";
import { FirebaseAnalytics } from "@/components/firebase-analytics";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { SiteChrome } from "@/components/site-chrome";
import { ConciergeChat } from "@/components/concierge/concierge-chat";

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  axes: ["opsz", "SOFT", "WONK"],
  style: ["normal", "italic"],
});
const body = Manrope({ subsets: ["latin"], variable: "--font-body" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#d6e1de",
};

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "TLC Holidays",
  },
  icons: { apple: "/icons/travel-192.png" },
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://tlcholidays.in",
  ),
  title: {
    default: "TLC Holidays — Personal holidays, beautifully planned",
    template: "%s | TLC Holidays",
  },
  description:
    "Discover international and Indian holidays shaped around your dates, interests and budget with TLC Holidays, Kanpur.",
  openGraph: {
    title: "TLC Holidays",
    description: "Your personal gateway to the world.",
    images: ["/images/hero-braies.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <FirebaseAnalytics />
        <TravelPwa />
        <TravelNotebookProvider>
          <SiteChrome>{children}</SiteChrome>
          <ConciergeChat />
          <MobileBottomNav />
        </TravelNotebookProvider>
      </body>
    </html>
  );
}
