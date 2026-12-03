import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Metusk Admin | Dashboard",
  description: "Metusk Admin — your marketplace, at a glance.",
  icons: { icon: "/metusk-logo.png" },
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
