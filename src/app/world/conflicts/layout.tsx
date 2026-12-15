import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./_coldwar/theme.css";
import { ColdWarDialHydrator } from "./_coldwar/ColdWarDialHydrator";

const coldWarMono = localFont({
  src: [
    { path: "../../../../public/fonts/IBMPlexMono-Regular.ttf", weight: "400" },
    { path: "../../../../public/fonts/IBMPlexMono-Medium.ttf", weight: "500" },
    { path: "../../../../public/fonts/IBMPlexMono-SemiBold.ttf", weight: "600" },
    { path: "../../../../public/fonts/IBMPlexMono-Bold.ttf", weight: "700" },
  ],
  display: "swap",
  variable: "--font-cold-war-mono",
});

export default function ConflictsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`cw-root ${coldWarMono.variable}`}>
      <ColdWarDialHydrator />
      {children}
    </div>
  );
}
