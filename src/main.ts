import { NestFactory, HttpAdapterHost } from '@nestjs/core';
import { DatabaseErrorFilter } from './common';
import { AppModule } from './app.module.js';
import * as express from 'express';
import { join } from 'path';
import { ENV } from './env';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.useGlobalFilters(new DatabaseErrorFilter(app.get(HttpAdapterHost).httpAdapter));
  // Behind the host's proxy: take the visitor's address from it.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  app.use(
    express.json({
      limit: '2mb',
      verify: (req: any, _res: any, buf: Buffer) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ limit: '2mb', extended: true }));

  app.enableCors({
    origin: [
      'https://nivora.abduljabbartech.me',
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3005',
      // The shop's own address, e.g. https://example.com (comma separated).
      ...(process.env.WEB_ORIGIN?.split(',').map((o) => o.trim()) || []),
    ],
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Accept, Authorization, X-Requested-With',
  });
  
  app.use('/uploads', express.static(join(process.cwd(), 'uploads')));

  await app.listen(ENV.PORT);
}
bootstrap();
