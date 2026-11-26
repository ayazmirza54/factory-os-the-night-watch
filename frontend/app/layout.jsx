import "./globals.css";

export const metadata = {
  title: "Night Watch",
  description: "Overnight data-pipeline failure triage with a human voice gate. Synthetic data.",
  manifest: "/manifest.json",
};
export const viewport = { themeColor: "#0b0f14", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
