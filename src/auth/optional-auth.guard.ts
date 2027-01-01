import { Injectable, ExecutionContext } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

// For routes that guests may use: sets req.user when there is a valid login.
@Injectable()
export class OptionalAuthGuard extends JwtAuthGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      await super.canActivate(context);
    } catch {
      // a guest
    }
    return true;
  }

  handleRequest(_err: any, user: any) {
    return user || undefined;
  }
}
