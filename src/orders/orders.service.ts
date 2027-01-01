import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { liveOffer } from '../products/price';
import { readOrder, SHIPPING_FEE } from './order-input';
import { PrismaService } from '../prisma/prisma.service.js';
import { WhatsappService } from '../whatsapp/whatsapp.service.js';

@Injectable()
export class OrdersService {
  constructor(
    private prisma: PrismaService,
    private whatsappService: WhatsappService,
  ) {}

  async create(userId: string | null, body: any) {
    const { items, details } = readOrder(body);
    const order = await this.prisma.$transaction(async (tx) => {
      const wanted = new Map<string, number>();
      for (const item of items) wanted.set(item.productId, (wanted.get(item.productId) || 0) + item.quantity);

      const products = await tx.product.findMany({ where: { id: { in: [...wanted.keys()] } } });
      const byId = new Map(products.map((p) => [p.id, p]));

      // Sorted, so that two orders never lock the same rows in opposite order.
      for (const [id, quantity] of [...wanted].sort()) {
        const product = byId.get(id);
        if (!product || product.visibleStatus === 'not show' || product.status === 'upcoming') {
          throw new BadRequestException('A product in your cart is no longer available');
        }
        // Check and take in one step, so the last item cannot be sold twice.
        const taken = await tx.product.updateMany({
          where: { id, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (!taken.count) throw new BadRequestException(`Not enough stock for ${product.name}`);
      }

      const priceOf = (id: string) => liveOffer(byId.get(id)!) ?? byId.get(id)!.price;
      const subtotal = items.reduce((sum, i) => sum + priceOf(i.productId) * i.quantity, 0);
      const settings = await tx.siteSetting.findFirst();
      const free = settings && settings.freeShippingThreshold > 0 && subtotal >= settings.freeShippingThreshold;
      const shipping = free ? 0 : SHIPPING_FEE[details.shippingMethod as keyof typeof SHIPPING_FEE];

      const createdOrder = await tx.order.create({
        data: {
          userId,
          total: subtotal + shipping,
          ...details,
          items: { create: items.map((i) => ({ ...i, price: priceOf(i.productId) })) },
          statusHistory: { create: { status: 'PENDING', note: 'Order placed' } },
        },
        include: {
          items: { include: { product: true } },
          statusHistory: true,
          user: true,
        },
      });

      // Clear the user's cart
      const cart = userId ? await tx.cart.findUnique({ where: { userId } }) : null;
      if (cart) await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

      return createdOrder;
    });

    // Send WhatsApp notification to store owner in the background
    this.whatsappService.sendOrderNotification(order).catch((err) => {
      console.error('WhatsApp notification error:', err);
    });

    return order;
  }

  async findAllForUser(userId: string, page = 1, limit = 10, status?: string, search?: string) {
    const skip = (page - 1) * limit;
    
    const whereClause: any = { userId };
    if (status && !Object.values(OrderStatus).includes(status.toUpperCase() as OrderStatus)) {
      throw new BadRequestException('Unknown order status');
    }
    
    if (status) {
      whereClause.status = status.toUpperCase();
    }
    
    if (search) {
      whereClause.id = { contains: search, mode: 'insensitive' };
    }

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where: whereClause,
        skip,
        take: Number(limit),
        include: { 
          items: { include: { product: true } },
          statusHistory: { orderBy: { createdAt: 'desc' } }
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.order.count({ where: whereClause })
    ]);

    return {
      orders,
      total,
      totalPages: Math.ceil(total / limit)
    };
  }

  async findOne(id: string, userId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      include: { 
        items: { include: { product: true } },
        statusHistory: { orderBy: { createdAt: 'desc' } }
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async getAllAdminOrders(page = 1, limit = 20, status?: string) {
    const skip = (page - 1) * limit;
    
    const whereClause: any = {};
    if (status && !Object.values(OrderStatus).includes(status.toUpperCase() as OrderStatus)) {
      throw new BadRequestException('Unknown order status');
    }
    if (status) {
      whereClause.status = status.toUpperCase();
    }
    
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where: whereClause,
        skip,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { firstName: true, lastName: true, email: true, id: true }
          },
          items: {
            include: { product: { select: { name: true, imageUrl: true } } }
          },
          statusHistory: { orderBy: { createdAt: 'desc' } }
        }
      }),
      this.prisma.order.count({ where: whereClause })
    ]);

    return {
      orders,
      total,
      totalPages: Math.ceil(total / limit)
    };
  }

  async getDashboardStats() {
    const [totalOrders, pendingOrders, totalCustomers, recentOrders, revenueData] = await Promise.all([
      this.prisma.order.count(),
      this.prisma.order.count({ where: { status: 'PENDING' } }),
      this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
      this.prisma.order.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
          items: { include: { product: { select: { name: true, imageUrl: true } } } }
        }
      }),
      this.prisma.order.aggregate({
        _sum: { total: true },
        where: { status: { not: 'CANCELLED' } }
      })
    ]);

    return {
      totalRevenue: revenueData._sum.total || 0,
      totalOrders,
      pendingOrders,
      totalCustomers,
      recentOrders
    };
  }

  async getAdminOrderById(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: { product: true }
        },
        user: {
          select: { id: true, email: true, firstName: true, lastName: true }
        },
        statusHistory: { orderBy: { createdAt: 'desc' } }
      }
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async updateOrderStatus(id: string, status: any, note?: string) {
    if (!Object.values(OrderStatus).includes(status)) throw new BadRequestException('Unknown order status');
    return this.prisma.$transaction(async (tx) => {
      // A cancelled order has given its stock back, so it stays cancelled.
      const changed = await tx.order.updateMany({ where: { id, status: { not: 'CANCELLED' } }, data: { status } });
      if (!changed.count) await this.refuse(tx, { id }, 'A cancelled order cannot be changed');
      await tx.orderStatusHistory.create({ data: { orderId: id, status, note } });
      if (status === 'CANCELLED') await this.restock(tx, id);
      return tx.order.findUnique({ where: { id }, include: { statusHistory: true } });
    });
  }

  async cancelOrder(id: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.order.updateMany({
        where: { id, userId, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
      if (!changed.count) await this.refuse(tx, { id, userId }, 'Only pending orders can be cancelled');
      await tx.orderStatusHistory.create({ data: { orderId: id, status: 'CANCELLED', note: 'Cancelled by customer' } });
      await this.restock(tx, id);
      return tx.order.findUnique({ where: { id } });
    });
  }

  async deleteOrder(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id } });
      if (!order) throw new NotFoundException('Order not found');
      // Goods that never left the shop go back on the shelf.
      if (order.status === 'PENDING' || order.status === 'PROCESSING') await this.restock(tx, id);
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      await tx.orderStatusHistory.deleteMany({ where: { orderId: id } });
      return tx.order.delete({ where: { id } });
    });
  }

  private async refuse(tx: Prisma.TransactionClient, where: { id: string; userId?: string }, reason: string): Promise<never> {
    if (!(await tx.order.findFirst({ where }))) throw new NotFoundException('Order not found');
    throw new BadRequestException(reason);
  }

  private async restock(tx: Prisma.TransactionClient, orderId: string) {
    const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { productId: 'asc' } });
    for (const item of items) {
      await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity } } });
    }
  }
}
