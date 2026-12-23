import { Reflector } from '@nestjs/core';

/** Opens an endpoint to requests without authentication. */
export const Public = Reflector.createDecorator<void, true>({
  transform: () => true,
});
