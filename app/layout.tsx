import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JD Tech Scanner",
  description: "Extract hard tech stack from job descriptions with Gemini",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
