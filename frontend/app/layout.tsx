import type { Metadata, Viewport } from "next";
import "./globals.css";
import Logo from "@/components/Logo";
import PWARegister from "@/components/PWARegister";

export const metadata: Metadata = {
  title: "cpak - Cross Platform Achievement Keeper",
  description: "Self-hosted trophy hunter for Steam, Xbox, PlayStation",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.svg",
    apple: "/icons/icon-192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "CPAK",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <nav className="border-b border-gray-800 bg-gray-900/50 backdrop-blur">
          <div className="container mx-auto px-4 py-3 flex items-center justify-between gap-4">
            <Logo />
            <div className="flex gap-4 text-sm overflow-x-auto no-scrollbar">
              <a href="/steam" className="whitespace-nowrap hover:text-[var(--steam-accent)] transition">Steam</a>
              <a href="/xbox" className="whitespace-nowrap hover:text-[var(--xbox-accent)] transition">Xbox</a>
              <a href="/playstation" className="whitespace-nowrap hover:text-[var(--playstation-accent)] transition">PlayStation</a>
              <a href="/settings" className="whitespace-nowrap hover:text-gray-300 transition">Settings</a>
            </div>
          </div>
        </nav>
        <main className="container mx-auto px-4 py-8">{children}</main>
        <PWARegister />
      </body>
    </html>
  );
}
