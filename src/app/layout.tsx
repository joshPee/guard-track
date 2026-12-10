import type { Metadata } from "next";
import { fraunces, ibmPlexSans, ibmPlexMono } from "@/lib/fonts";
import "./globals.css";
import Providers from "@/components/providers";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "PCC Guard Attendance Portal",
  description: "Security Guard Attendance Management System for Pentecost Convention Centre",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full",
        "antialiased",
        fraunces.variable,
        ibmPlexSans.variable,
        ibmPlexMono.variable
      )}
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:wght@400;500;600&family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <style>{`:root{--font-fraunces:'Fraunces',serif;--font-ibm-plex-sans:'IBM Plex Sans',sans-serif;--font-ibm-plex-mono:'IBM Plex Mono',monospace;}`}</style>
      </head>
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
