import type { Metadata } from "next";
import "@/styles/design-tokens.css";
import "@/styles/shell.css";

export const metadata: Metadata = {
  title: { default: "Lorsain Online", template: "%s · Lorsain Online" },
  description: "Persistent multiplayer political simulation in the Republic of Terena.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
