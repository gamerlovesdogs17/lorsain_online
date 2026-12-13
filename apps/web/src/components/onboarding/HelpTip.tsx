"use client";

import { useId, useState } from "react";
import Link from "next/link";

type Props = {
  label?: string;
  children: React.ReactNode;
  href?: string;
  hrefLabel?: string;
};

/** Compact contextual explanation for unfamiliar mechanics. */
export function HelpTip({
  label = "What is this?",
  children,
  href,
  hrefLabel = "Learn more",
}: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <span className="lo-help-tip">
      <button
        type="button"
        className="lo-help-tip-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
      </button>
      {open ? (
        <span className="lo-help-tip-panel" id={panelId} role="note">
          {children}
          {href ? (
            <>
              {" "}
              <Link href={href}>{hrefLabel}</Link>
            </>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
