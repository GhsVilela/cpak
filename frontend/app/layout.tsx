import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import AppShell from "@/components/AppShell";
import PWARegister from "@/components/PWARegister";
import { DemoInit } from "../components/DemoInit";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

const onest = localFont({
  src: "./fonts/onest-latin-variable.woff2",
  variable: "--font-onest",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  applicationName: "Cross Platform Achievement Keeper",
  title: "CPAK - Cross Platform Achievement Keeper",
  description: "Self-hosted trophy hunter for Steam, Xbox, PlayStation",
  icons: {
    icon: `${basePath}/favicon.svg`,
    apple: `${basePath}/apple-touch-icon.png`,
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
        <DemoInit />
        <AppShell>{children}</AppShell>
        <PWARegister />
      </body>
    </html>
  );
}
