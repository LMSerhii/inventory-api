import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { SessionsRepository } from './sessions.repository.js';

/** The session of the request, with its Employee. */
export type CurrentSession = NonNullable<
  Awaited<ReturnType<SessionsRepository['findActive']>>
>;

export interface AuthenticatedRequest {
  headers: { authorization?: string };
  session: CurrentSession;
}

export const CurrentSession = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().session,
);
