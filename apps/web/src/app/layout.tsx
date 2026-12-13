import type { Metadata } from "next";
import "@/styles/design-tokens.css";
import "@/styles/shell.css";
import "@/styles/concept-e.css";
import { AuthSessionProvider } from "@/components/shell/AuthSessionProvider";
import { THEME_INIT_SCRIPT } from "@/components/shell/ThemeToggle";

export const metadata: Metadata = {
  title: { default: "Lorsain Online", template: "%s · Lorsain Online" },
  description: "Persistent multiplayer political simulation in the Republic of Terena.",
  applicationName: "Lorsain Online",
  icons: {
    icon: [
      { url: "/brand/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/lorsain-mark.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/brand/lorsain-mark-180.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "Lorsain Online",
    description: "Persistent multiplayer political simulation in the Republic of Terena.",
    siteName: "Lorsain Online",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning data-theme="light">
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <AuthSessionProvider>{children}</AuthSessionProvider>
      </body>
    </html>
  );
}
