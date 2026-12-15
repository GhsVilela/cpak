import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import AppShell from "@/components/AppShell";

const onest = localFont({
  src: "./fonts/onest-latin-variable.woff2",
  variable: "--font-onest",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  applicationName: "Cross Platform Achievement Keeper",
  title: "cpak - Cross Platform Achievement Keeper",
  description: "Self-hosted trophy hunter for Steam, Xbox, PlayStation",
  icons: {
    icon: "/favicon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080a0f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={onest.variable}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
