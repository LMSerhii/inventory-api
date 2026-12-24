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
import { Roles } from '../auth/roles.decorator.js';
import {
  newProductSchema,
  productChangesSchema,
  type NewProduct,
  type ProductChanges,
} from './product.schema.js';
import { ProductsService } from './products.service.js';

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

  @Roles(['SUPER_ADMIN', 'ADMIN', 'MANAGER'])
  @Post()
  create(@Body({ schema: newProductSchema }) body: NewProduct) {
    return this.products.create(body);
  }

  @Roles(['SUPER_ADMIN', 'ADMIN', 'MANAGER'])
  @Patch(':id')
  update(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: productChangesSchema }) body: ProductChanges,
  ) {
    return this.products.update(id, body);
  }

  @Roles(['SUPER_ADMIN', 'ADMIN', 'MANAGER'])
  @Post(':id/archive')
  @HttpCode(200)
  archive(@Param('id', { schema: idSchema }) id: string) {
    return this.products.archive(id);
  }

  @Roles(['SUPER_ADMIN', 'ADMIN', 'MANAGER'])
  @Post(':id/restore')
  @HttpCode(200)
  restore(@Param('id', { schema: idSchema }) id: string) {
    return this.products.restore(id);
  }
}
