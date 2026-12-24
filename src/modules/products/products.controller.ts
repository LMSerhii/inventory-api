import { Body, Controller, Get, Post } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';
import { newProductSchema, type NewProduct } from './product.schema.js';
import { ProductsService } from './products.service.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list() {
    return this.products.list();
  }

  @Roles(['SUPER_ADMIN', 'ADMIN', 'MANAGER'])
  @Post()
  create(@Body({ schema: newProductSchema }) body: NewProduct) {
    return this.products.create(body);
  }
}
