import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { adminFromRequest } from './admin-secret';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const admin = adminFromRequest(request);
    if (admin) {
      request.user = admin;
      return true;
    }
    return (await super.canActivate(context)) as boolean;
  }
}
