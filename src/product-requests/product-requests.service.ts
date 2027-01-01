import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProductRequestsService {
  constructor(private prisma: PrismaService) {}

  // The owner comes from the login and the status from us, never from the form.
  async create(userId: string | null, body: any) {
    const text = (value: any, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '') || null;
    const title = text(body?.title);
    const customerName = text(body?.customerName);
    const customerPhone = text(body?.customerPhone, 30);
    if (!title || !customerName || !customerPhone) {
      throw new BadRequestException('Product name, your name and phone number are required');
    }
    const images = (Array.isArray(body.images) ? body.images : [])
      .filter((url: any) => typeof url === 'string' && /^https?:\/\//.test(url))
      .slice(0, 10);
    const quantity = Number.isInteger(body.quantity) && body.quantity > 0 ? Math.min(body.quantity, 1000) : 1;
    return this.prisma.productRequest.create({
      data: {
        title, customerName, customerPhone, images, quantity, userId,
        model: text(body.model), color: text(body.color), size: text(body.size),
      },
    });
  }

  async findAll() {
    return this.prisma.productRequest.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: true },
    });
  }

  async findByUserId(userId: string) {
    return this.prisma.productRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const req = await this.prisma.productRequest.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!req) {
      throw new NotFoundException('Product request not found');
    }
    return req;
  }

  async updateStatus(id: string, status: string) {
    if (!['PENDING', 'REVIEWED', 'FULFILLED', 'REJECTED'].includes(status)) {
      throw new BadRequestException('Unknown status');
    }
    return this.prisma.productRequest.update({
      where: { id },
      data: { status },
    });
  }

  async remove(id: string) {
    const req = await this.prisma.productRequest.findUnique({ where: { id } });
    if (!req) {
      throw new NotFoundException('Product request not found');
    }
    return this.prisma.productRequest.delete({
      where: { id },
    });
  }
}
