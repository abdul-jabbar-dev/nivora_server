import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs';
import { liveOffer } from '../products/price';

const strip = (value: any): any => {
  if (Array.isArray(value)) return value.map(strip);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  const out: any = Object.fromEntries(
    Object.entries(value).filter(([k]) => k !== 'sourceInfo').map(([k, v]) => [k, strip(v)]),
  );
  if ('offerPrice' in out) out.offerPrice = liveOffer(value);
  return out;
};

// Products travel inside carts, orders and lists, so every answer except the
// admin's is cleaned here: no supplier details, no expired offer.
@Injectable()
export class HideSupplierInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    return next.handle().pipe(map((body) => (req.user?.role === 'ADMIN' ? body : strip(body))));
  }
}
