import { ConsoleEmailTransport } from "./console-transport";
import { ResendEmailTransport } from "./resend-transport";
import type { EmailTransport } from "./types";

export type { EmailMessage, EmailTransport } from "./types";

/**
 * Provider abstraction.
 * - production: requires EMAIL_TRANSPORT=resend + RESEND_API_KEY (or fails closed)
 * - development: console transport by default
 * AUTH_DEV_AUTO_VERIFY must never be true in production (enforced in auth register).
 */
export function getEmailTransport(): EmailTransport {
  const isProd = process.env.NODE_ENV === "production";
  const transport = process.env.EMAIL_TRANSPORT ?? (isProd ? "resend" : "console");

  if (transport === "console") {
    if (isProd && process.env.ALLOW_CONSOLE_EMAIL !== "true") {
      throw new Error("Console email transport is not allowed in production");
    }
    return new ConsoleEmailTransport();
  }

  if (transport === "resend") {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM ?? "Lorsain Online <noreply@lorsain.example>";
    if (!key) throw new Error("RESEND_API_KEY is required for resend transport");
    return new ResendEmailTransport(key, from);
  }

  throw new Error(`Unknown EMAIL_TRANSPORT: ${transport}`);
}
