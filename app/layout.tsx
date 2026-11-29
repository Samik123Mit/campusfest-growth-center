import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { TopBar } from "@/components/TopBar";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CampusFest Growth Center",
  description: "Measure, diagnose and plan CampusFest attendance, with a copilot grounded in the data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <body className="min-h-dvh">
        <Suspense fallback={<div className="h-14 border-b border-line bg-surface" />}>
          <TopBar />
        </Suspense>
        <main className="mx-auto max-w-[1360px] 2xl:max-w-[1760px] px-4 py-8 sm:px-8 sm:py-12">{children}</main>
      </body>
    </html>
  );
}
