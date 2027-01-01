import { Module } from '@nestjs/common';
import { SiteSettingsService } from './site-settings.service';
import { SiteSettingsController } from './site-settings.controller';
import { WhatsappModule } from '../whatsapp/whatsapp.module.js';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule, WhatsappModule],
  controllers: [SiteSettingsController],
  providers: [SiteSettingsService],
})
export class SiteSettingsModule {}
