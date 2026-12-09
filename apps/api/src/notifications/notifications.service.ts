import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import axios from 'axios';
import { DbService } from '../common/shared.module';
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly mail: Transporter;
  constructor(private readonly db: DbService) {
    this.mail = createTransport({ host: process.env.SMTP_HOST || 'localhost', port: Number(process.env.SMTP_PORT || 1025), secure: Number(process.env.SMTP_PORT) === 465, connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000, ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } } : {}) });
  }
  async sendOtp(email: string, code: string) {
    await this.mail.sendMail({ from: process.env.MAIL_FROM || 'MAISON DAMAS <no-reply@maison-damas.local>', to: email, subject: 'رمز الدخول إلى MAISON DAMAS', text: `رمز التحقق: ${code}\nينتهي بعد 5 دقائق. لا تشاركه مع أي شخص.` });
  }
  async deliver(eventId: string, recipientId: string, subject: string, message: string) {
    const user = await this.db.user.findUnique({ where: { id: recipientId } });
    if (!user) return;
    await this.sendOnce(eventId, 'email', user.id, async () => {
      await this.mail.sendMail({ from: process.env.MAIL_FROM || 'MAISON DAMAS <no-reply@maison-damas.local>', to: user.email, subject, text: message });
    });
    if (process.env.PAID_INTEGRATIONS_ENABLED === 'true' && user.whatsappOptIn && user.phone && process.env.WHATSAPP_PROVIDER !== 'none') {
      await this.sendOnce(eventId, 'whatsapp', user.id, async () => {
        if (process.env.WHATSAPP_PROVIDER === 'meta' && process.env.META_WA_TOKEN && process.env.META_WA_PHONE_NUMBER_ID) {
          await axios.post(`https://graph.facebook.com/v23.0/${process.env.META_WA_PHONE_NUMBER_ID}/messages`, { messaging_product: 'whatsapp', to: user.phone, type: 'text', text: { body: message } }, { headers: { Authorization: `Bearer ${process.env.META_WA_TOKEN}` }, timeout: 8000, maxRedirects: 0 });
        } else if (process.env.WHATSAPP_PROVIDER === 'green' && process.env.GREEN_API_INSTANCE && process.env.GREEN_API_TOKEN) {
          await axios.post(`https://api.green-api.com/waInstance${process.env.GREEN_API_INSTANCE}/sendMessage/${process.env.GREEN_API_TOKEN}`, { chatId: `${user.phone.replace(/\D/g,'')}@c.us`, message }, { timeout: 8000, maxRedirects: 0 });
        } else throw new Error('WhatsApp provider is not configured');
      });
    }
  }
  private async sendOnce(eventId: string, channel: string, recipientId: string, fn: () => Promise<void>) {
    const record = await this.db.notificationDelivery.upsert({ where: { eventId_channel_recipientId: { eventId, channel, recipientId } }, update: {}, create: { eventId, channel, recipientId } });
    if (record.status === 'SENT') return;
    try {
      await fn();
      await this.db.notificationDelivery.update({ where: { id: record.id }, data: { status: 'SENT', sentAt: new Date(), lastError: null } });
    } catch (e) {
      await this.db.notificationDelivery.update({ where: { id: record.id }, data: { status: 'FAILED', lastError: 'delivery_failed' } });
      this.logger.warn(`Notification failed: ${channel}/${eventId}`);
      throw e;
    }
  }
}
