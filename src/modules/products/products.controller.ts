import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { Role } from '../../generated/prisma/client.js';
import { Roles } from '../auth/roles.decorator.js';
import {
  newProductSchema,
  productChangesSchema,
  type NewProduct,
  type ProductChanges,
} from './product.schema.js';
import { ProductsService } from './products.service.js';

/** The Roles that can manage Products. */
const managingRoles: Role[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];

// Any UUID that PostgreSQL accepts; other text would make the query fail.
const idSchema = z.guid();

const archivedSchema = z.enum(['true', 'false']).default('false');

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(
    @Query('archived', { schema: archivedSchema })
    archived: z.infer<typeof archivedSchema>,
  ) {
    return this.products.list(archived === 'true');
  }

  @Roles(managingRoles)
  @Post()
  create(@Body({ schema: newProductSchema }) body: NewProduct) {
    return this.products.create(body);
  }

  @Roles(managingRoles)
  @Patch(':id')
  update(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: productChangesSchema }) body: ProductChanges,
  ) {
    return this.products.update(id, body);
  }

  @Roles(managingRoles)
  @Post(':id/archive')
  @HttpCode(200)
  archive(@Param('id', { schema: idSchema }) id: string) {
    return this.products.archive(id);
  }

  @Roles(managingRoles)
  @Post(':id/restore')
  @HttpCode(200)
  restore(@Param('id', { schema: idSchema }) id: string) {
    return this.products.restore(id);
  }
}
