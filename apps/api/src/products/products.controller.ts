import { LegacyIdentityService } from '../common/legacy-identity.service';
import { Controller, Get, Param, Query, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ProductFiltersSchema } from '@maison/contracts';
import { DbService } from '../common/shared.module';
import { parse } from '../common/validation';
@Controller('products')
export class ProductsController {
  constructor(private readonly db: DbService, private readonly legacy: LegacyIdentityService) {}
  @Get() async list(@Query() q: Record<string, unknown>) {
    const f = parse(ProductFiltersSchema, q);
    const where: Prisma.ProductWhereInput = {
      isPublished: true,
      ...(f.gender ? { gender: f.gender } : {}), ...(f.fulfillment ? { fulfillment: f.fulfillment } : {}),
      ...(f.category ? { category: f.category } : {}),
      ...(f.fabric ? { fabric: { contains: f.fabric, mode: 'insensitive' } } : {}),
      ...(f.brand ? { brand: { contains: f.brand, mode: 'insensitive' } } : {}),
      ...(f.search ? { OR: [ { titleAr: { contains: f.search, mode: 'insensitive' } }, { brand: { contains: f.search, mode: 'insensitive' } }, { fabric: { contains: f.search, mode: 'insensitive' } }, { descriptionAr: { contains: f.search, mode: 'insensitive' } } ] } : {})
    };
    const [items, total] = await this.db.$transaction([this.db.product.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (f.page-1)*f.limit, take: f.limit }), this.db.product.count({ where })]);
    return { items, total, page: f.page, pages: Math.ceil(total / f.limit) };
  }
  @Get('suggestions') async suggestions(@Query('q') query = '') {
    const q = query.slice(0, 60).trim();
    if (q.length < 2) return { brands: [], products: [] };
    const products = await this.db.product.findMany({ where: { isPublished: true, OR: [{ titleAr: { contains: q, mode: 'insensitive' } }, { brand: { contains: q, mode: 'insensitive' } }] }, take: 6, select: { id: true, titleAr: true, slug: true, brand: true } });
    return { brands: [...new Set(products.map(p => p.brand))], products };
  }
  @Get('exchange') exchange() {
    const rate = Number(process.env.FX_RATE_SYP_PER_USD);
    return { base: 'USD', quote: 'SYP', sypPerUsd: Number.isFinite(rate) && rate > 0 ? rate : null, updatedAt: process.env.FX_RATE_UPDATED_AT || null, source: 'operator-configured' };
  }
  @Get('highstyle/catalog') legacyCatalog(@Query('search') search='') { return this.legacy.catalog(search); }
  @Get(':slug') async one(@Param('slug') slug: string) {
    const product = await this.db.product.findUnique({ where: { slug } });
    if (!product || !product.isPublished) throw new NotFoundException('القطعة غير متاحة');
    return product;
  }
}
