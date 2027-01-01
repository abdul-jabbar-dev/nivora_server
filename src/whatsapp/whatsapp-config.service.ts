import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ENV } from '../env.js';

const TEXT = ['phoneNumberId', 'businessAccountId', 'verifyToken', 'adminNumber', 'templateName'] as const;
const SECRET = ['accessToken', 'appSecret'] as const; // written, never sent back

@Injectable()
export class WhatsappConfigService {
  constructor(private prisma: PrismaService) {}

  private async manual() {
    return !!(await this.prisma.siteSetting.findFirst())?.whatsappManual;
  }

  /** The keys to use now, or null: not connected, or the shop sends by hand. */
  async active() {
    if (await this.manual()) return null;
    const c = await this.prisma.whatsappConfig.findFirst();
    if (!c?.enabled) return null;
    // New orders go to the shop's WhatsApp number unless another one is given.
    return { ...c, adminNumber: c.adminNumber || (await this.prisma.siteSetting.findFirst())?.whatsapp || '' };
  }

  async view() {
    const c: any = (await this.prisma.whatsappConfig.findFirst()) ?? {};
    return {
      manual: await this.manual(),
      enabled: !!c.enabled,
      ...Object.fromEntries(TEXT.map((k) => [k, c[k] ?? ''])),
      hasAccessToken: !!c.accessToken,
      hasAppSecret: !!c.appSecret,
      webhookUrl: `${ENV.BACKEND_URL.replace(/\/$/, '')}/webhooks/whatsapp`,
    };
  }

  /** Only the fields given are changed. An empty secret keeps the stored one. */
  async save(input: Record<string, unknown> = {}) {
    const data: any = {};
    for (const k of TEXT) if (typeof input[k] === 'string') data[k] = (input[k] as string).trim().slice(0, 200) || null;
    for (const k of SECRET) if (typeof input[k] === 'string' && (input[k] as string).trim()) data[k] = (input[k] as string).trim().slice(0, 1000);
    if (typeof input.enabled === 'boolean') data.enabled = input.enabled;
    const old: any = await this.prisma.whatsappConfig.findFirst();
    // Giving the token is connecting: nothing else has to be switched on.
    if (data.accessToken && data.enabled === undefined) data.enabled = true;
    const next = { ...old, ...data };
    if (next.enabled && !(next.phoneNumberId && next.accessToken))
      throw new BadRequestException('To connect the API, give the access token and the phone number ID.');
    if (old) await this.prisma.whatsappConfig.update({ where: { id: old.id }, data });
    else await this.prisma.whatsappConfig.create({ data });
    return this.view();
  }
}
