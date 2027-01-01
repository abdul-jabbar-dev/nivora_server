import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { WhatsappConfigService } from './whatsapp-config.service.js';

@Controller('whatsapp-config')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class WhatsappConfigController {
  constructor(private readonly config: WhatsappConfigService) {}

  @Get()
  view() {
    return this.config.view();
  }

  @Put()
  save(@Body() body: Record<string, unknown>) {
    return this.config.save(body);
  }
}
