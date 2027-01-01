import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs';

const strip = (value: any): any => {
  if (Array.isArray(value)) return value.map(strip);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value).filter(([k]) => k !== 'sourceInfo').map(([k, v]) => [k, strip(v)]),
  );
};

// Products travel inside carts, orders and lists, so the supplier is removed
// from every answer except the admin's.
@Injectable()
export class HideSupplierInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    return next.handle().pipe(map((body) => (req.user?.role === 'ADMIN' ? body : strip(body))));
  }
}
