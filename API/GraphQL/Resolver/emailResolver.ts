import { createMailTransport } from "../../Services/mailTransport";

type InvoiceArgs = {
  invoice: { id: string; finalTotal: number; user: { email: string; firstname: string } };
  pdfBase64: string;
};

export = {
  Mutation: {
    sendInvoiceEmail: async (_: unknown, { invoice, pdfBase64 }: InvoiceArgs) => {
      if (!invoice?.user?.email || !pdfBase64 || !Number.isFinite(invoice.finalTotal)) return false;
      const { USER_EMAIL, USER_EMAIL_PASSWORD, SMTP_HOST, SMTP_FROM } = process.env;
      try {
        const transport = createMailTransport(!SMTP_HOST && USER_EMAIL && USER_EMAIL_PASSWORD
          ? { SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "465", USER_EMAIL, USER_EMAIL_PASSWORD }
          : process.env);
        if (!transport) return false;
        await transport.sendMail({
          from: SMTP_FROM || USER_EMAIL,
          to: invoice.user.email,
          subject: `Invoice #${invoice.id}`,
          text: `Dear ${invoice.user.firstname},\n\nPlease find your invoice attached.\n\nTotal Amount: $${invoice.finalTotal.toFixed(2)}\n\nThank you for your purchase!`,
          attachments: [{ filename: `Invoice_${invoice.id}.pdf`, content: Buffer.from(pdfBase64, "base64") }],
        });
        return true;
      } catch {
        return false;
      }
    },
  },
};
