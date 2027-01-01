import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { HideSupplierInterceptor } from './auth/hide-supplier.interceptor';
import { NewsletterModule } from './newsletter/newsletter.module';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { ProductsModule } from './products/products.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { WatchlistModule } from './watchlist/watchlist.module.js';
import { UploadModule } from './upload/upload.module.js';
import { CartModule } from './cart/cart.module';
import { ReviewsModule } from './reviews/reviews.module';
import { ProductRequestsModule } from './product-requests/product-requests.module';
import { BillboardsModule } from './billboards/billboards.module.js';
import { SiteSettingsModule } from './site-settings/site-settings.module.js';
import { WhatsappModule } from './whatsapp/whatsapp.module.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    ProductsModule,
    OrdersModule,
    WatchlistModule,
    UploadModule,
    CartModule,
    ReviewsModule,
    ProductRequestsModule,
    BillboardsModule,
    SiteSettingsModule,
    WhatsappModule,
    NewsletterModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_INTERCEPTOR, useClass: HideSupplierInterceptor }],
})
export class AppModule {}
