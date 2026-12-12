import type { Metadata } from "next";
import "@/styles/design-tokens.css";
import "@/styles/shell.css";
import "@/styles/concept-e.css";
import { THEME_INIT_SCRIPT } from "@/components/shell/ThemeToggle";

export const metadata: Metadata = {
  title: { default: "Lorsain Online", template: "%s · Lorsain Online" },
  description: "Persistent multiplayer political simulation in the Republic of Terena.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning data-theme="light">
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
