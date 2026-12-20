import { createMailTransport } from "../Services/mailTransport";
type Message = { to: string; subject: string; text?: string; html?: string };

export = async function sendEmail(message: Message) {
  const transporter = createMailTransport();
  if (!transporter) throw new Error("Email delivery is not configured");
  try {
    await transporter.sendMail({ from: process.env.SMTP_FROM || process.env.USER_EMAIL, ...message });
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : "SEND_FAILED";
    console.error("Email delivery failed", code);
    throw new Error("Failed to send email. Please try again.");
  }
};
