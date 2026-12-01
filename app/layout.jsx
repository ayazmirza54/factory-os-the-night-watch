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

export const metadata = {
  title: "Night Watch",
  description: "Overnight data-pipeline failure triage with a human voice gate. Synthetic data.",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg" },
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
        <Toaster theme="dark" position="bottom-right" />
      </body>
    </html>
  );
}
