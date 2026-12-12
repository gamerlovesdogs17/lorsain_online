import Link from "next/link";
import { GameShell } from "@/components/shell/GameShell";

export default function NotFound() {
  return (
    <GameShell>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Navigation</p>
        <h1>Page not found</h1>
        <p className="lo-page-sub">That route is not part of the living archive.</p>
      </div>
      <p>
        <Link href="/" className="lo-btn lo-btn-primary">
          Return home
        </Link>
      </p>
    </GameShell>
  );
}
