import { Reflector } from '@nestjs/core';

/** Opens an endpoint to an Employee who has not changed their Temporary Password yet. */
export const AllowTemporaryPassword = Reflector.createDecorator<void, true>({
  transform: () => true,
});
