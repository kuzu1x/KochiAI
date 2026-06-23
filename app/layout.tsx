import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ask Kochi",
  description: "A focused League of Legends coaching chat prototype.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
