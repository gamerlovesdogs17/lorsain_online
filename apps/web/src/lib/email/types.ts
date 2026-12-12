export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export interface EmailTransport {
  send(message: EmailMessage): Promise<{ id: string }>;
}
