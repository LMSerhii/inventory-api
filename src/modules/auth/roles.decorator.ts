import { Reflector } from '@nestjs/core';
import type { Role } from '../../generated/prisma/client.js';

/** Limits an endpoint to these Roles. On a class, it applies to every method without its own limit. */
export const Roles = Reflector.createDecorator<Role[]>();
