import { Module } from '@nestjs/common';
import { WhatsappConfigService } from './whatsapp-config.service.js';
import { WhatsappConfigController } from './whatsapp-config.controller.js';
import { WhatsappService } from './whatsapp.service.js';
import { WhatsappWebhookController } from './whatsapp-webhook.controller.js';
import { WhatsappWebhookService } from './whatsapp-webhook.service.js';

@Module({
  controllers: [WhatsappWebhookController, WhatsappConfigController],
  providers: [WhatsappService, WhatsappWebhookService, WhatsappConfigService],
  exports: [WhatsappService, WhatsappWebhookService, WhatsappConfigService],
})
export class WhatsappModule {}
