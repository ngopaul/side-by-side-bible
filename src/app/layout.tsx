import type { Metadata } from "next";

import { AppFrame } from "@/components/app-frame";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Side-by-Side Bible",
    template: "%s · Side-by-Side Bible",
  },
  description: "Compare Bible translations in a shared, verse-aligned reader.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <AppFrame>{children}</AppFrame>
      </body>
    </html>
  );
}
