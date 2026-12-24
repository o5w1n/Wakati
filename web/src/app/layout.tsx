import type { Metadata, Viewport } from "next";
import { Inter, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Wakati: university timetabling", template: "%s · Wakati" },
  description:
    "Build a university semester timetable with no lecturer, room or student clashes, edit it by hand, and publish it to lecturers and students.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#f5f6f9",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${schibsted.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-page text-body">{children}</body>
    </html>
  );
}
