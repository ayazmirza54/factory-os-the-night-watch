import "./globals.css";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { DotPattern } from "@/components/ui/dot-pattern";
import { Snow, THEME_SCRIPT } from "@/components/theme-toggle";
import "@fontsource/cinzel/600.css";
import { cn } from "@/lib/utils";
import { Autopilot } from "@/components/autopilot";
import { Analytics } from "@vercel/analytics/next";

const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "https://factory-os-night-watch.vercel.app";
const DESCRIPTION = "Run the whole factory by voice. Seven AI stations, a human at every gate: approve, research and fix in English or Hindi.";

// favicon.ico, icon.svg, apple-icon.png, opengraph-image.png and twitter-image.png in app/ are picked up by Next.js;
// all are rendered by scripts/brand.mjs.
export const metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Night Watch · Factory OS", template: "%s · Night Watch" },
  description: DESCRIPTION,
  applicationName: "Night Watch",
  manifest: "/manifest.json",
  openGraph: { type: "website", siteName: "Night Watch · Factory OS", title: "Night Watch · Factory OS", description: DESCRIPTION, url: "/" },
  twitter: { card: "summary_large_image", title: "Night Watch · Factory OS", description: DESCRIPTION },
};
export const viewport = { themeColor: "#0a0a0a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={cn("dark", GeistSans.variable, GeistMono.variable)} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <DotPattern className="fixed inset-0 -z-10 text-foreground/10 [mask-image:radial-gradient(700px_circle_at_top,white,transparent)]" />
        <Snow />
        <TooltipProvider delayDuration={150}>{children}<Autopilot /></TooltipProvider>
        {/* bottom padding keeps it clear of the floating Autopilot launcher */}
        <footer className="px-4 pt-6 pb-24 text-center text-xs text-muted-foreground">
          Made by Ayaz × Claude × Gemini × Codex with ✨ and ⚡
        </footer>
        <Toaster theme="dark" position="bottom-right" />
        <Analytics />
      </body>
    </html>
  );
}
