import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";
import "./editor.css";
import "./merge-flow.css";
import "../shared/style-fields.css";

const title = "Subtitle Merger: show two subtitles at once";
const description =
  "Merge two subtitle files, such as English and German, into one SRT, ASS or WebVTT file. Runs in your browser; nothing is uploaded.";

export const metadata: Metadata = {
  // The preview image must be an absolute address; Next.js adds the base path itself.
  metadataBase: new URL("https://moritzbrantner.github.io"),
  title,
  description,
  openGraph: {
    type: "website",
    siteName: "Subtitle Merger",
    title,
    description,
    url: "https://moritzbrantner.github.io/subtitle-merger/merge/",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0a0c10",
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
