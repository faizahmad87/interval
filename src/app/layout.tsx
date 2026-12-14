import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { ServiceWorker } from "@/components/service-worker";
import { getCatalog } from "@/content/catalog";
import { CatalogProvider } from "@/state/catalog";
import { PREFS_BOOT_SCRIPT } from "@/state/prefs";
import { ProgressProvider } from "@/state/progress";
import { BASE_PATH } from "@/lib/base-path";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif-face", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono-face", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Interval", template: "%s · Interval" },
  description: "Small learning sessions, continuous progress, strong fundamentals.",
  applicationName: "Interval",
  manifest: `${BASE_PATH}/manifest.webmanifest`,
  appleWebApp: { capable: true, title: "Interval", statusBarStyle: "default" },
  icons: {
    icon: [{ url: `${BASE_PATH}/icons/icon.svg`, type: "image/svg+xml" }],
    apple: `${BASE_PATH}/icons/apple-touch-icon.png`,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fafaf9",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${serif.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT_SCRIPT }} />
      </head>
      <body>
        <CatalogProvider catalog={getCatalog()}>
          <ProgressProvider>
            <AppShell>{children}</AppShell>
          </ProgressProvider>
        </CatalogProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
