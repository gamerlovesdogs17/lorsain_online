import fs from "node:fs";
import path from "node:path";
import type { EmailMessage, EmailTransport } from "./types";

/** Development transport  -  logs messages; never used when NODE_ENV=production unless ALLOW_CONSOLE_EMAIL=true. */
export class ConsoleEmailTransport implements EmailTransport {
  async send(message: EmailMessage) {
    const id = `dev-${Date.now()}`;
    const record = { id, to: message.to, subject: message.subject, text: message.text, at: new Date().toISOString() };
    console.info("[email:dev]", { id, to: message.to, subject: message.subject });
    console.info("[email:dev] body:\n" + message.text);
    try {
      const out = path.resolve(process.cwd(), "..", "..", "docs", "qa", "phase1", "last-email.json");
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(record, null, 2));
    } catch (err) {
      console.warn("[email:dev] could not write last-email.json", err);
    }
    return { id };
  }
}
