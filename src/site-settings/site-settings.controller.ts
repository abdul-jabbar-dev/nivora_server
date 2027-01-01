import { Controller, Get, Patch, Body, UseGuards } from '@nestjs/common';
import { SiteSettingsService } from './site-settings.service';
import { Prisma, SiteSetting } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';
import { WhatsappConfigService } from '../whatsapp/whatsapp-config.service.js';

@Controller('site-settings')
export class SiteSettingsController {
  constructor(
    private readonly siteSettingsService: SiteSettingsService,
    private readonly whatsappConfig: WhatsappConfigService,
  ) {}

  @Get()
  async getSettings() {
    // The shop needs to know whether orders reach WhatsApp by themselves; only yes or no, never the keys.
    const settings = await this.siteSettingsService.getSettings();
    return { ...settings, whatsappApi: !!(await this.whatsappConfig.active()) };
  }

  @Patch()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateSettings(@Body() data: Partial<SiteSetting>) {
    return this.siteSettingsService.updateSettings(data);
  }
}
