import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AllowTemporaryPassword } from './allow-temporary-password.decorator.js';
import { AuthService } from './auth.service.js';
import type { AuthenticatedRequest } from './current-session.decorator.js';
import { Public } from './public.decorator.js';
import { Roles } from './roles.decorator.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get(Public, context.getHandler())) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer (\S+)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];
    const session = token && (await this.auth.findSession(token));
    if (!session) throw new UnauthorizedException();
    if (
      session.employee.temporaryPasswordExpiresAt &&
      !this.reflector.get(AllowTemporaryPassword, context.getHandler())
    ) {
      throw new ForbiddenException('Change the Temporary Password first');
    }
    const roles = this.reflector.getAllAndOverride(Roles, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && !roles.includes(session.employee.role)) {
      throw new ForbiddenException();
    }
    request.session = session;
    return true;
  }
}
