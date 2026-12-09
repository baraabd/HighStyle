import { sealMeasurements, openMeasurements } from '../common/private-data';
import { depositUsd } from '@maison/domain';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, QuoteStatus, RequestStatus, Role } from '@prisma/client';
import { RequestDraftSchema, QuoteSchema, StatusSchema, MeasurementSchema, QualityInspectionSchema } from '@maison/contracts';
import { DbService } from '../common/shared.module';
import { parse } from '../common/validation';
import { addEvent } from '../common/outbox';
import { MediaService } from '../media/media.service';
import type { AuthUser } from '../common/request-user';
@Injectable()
export class RequestsService {
  constructor(private readonly db: DbService, private readonly media: MediaService) {}
  async create(user: AuthUser, body: unknown) {
    const data = parse(RequestDraftSchema, body);
    if (data.imageKey) await this.media.validateOwnedImage(user.id, data.imageKey);
    if (data.productId) { const product = await this.db.product.findUnique({ where: { id: data.productId } }); if (!product?.isPublished) throw new BadRequestException('Product not available'); }
    return this.db.$transaction(async tx => {
      if (data.saveMeasurements && data.measurements) await tx.measurementProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, values: sealMeasurements(data.measurements) }, update: { values: sealMeasurements(data.measurements) } });
      const request = await tx.request.create({ data: {
        customerId: user.id, title: data.title, description: data.description, productId: data.productId, imageKey: data.imageKey,
        gender: data.gender, fulfillment: data.fulfillment, governorate: data.governorate, countryCode: data.countryCode, shareForQuotes: data.shareForQuotes,
        preferences: { color: data.colorPreference || '', fabric: data.fabricPreference || '' },
        ...(data.measurements ? { measurements: sealMeasurements(data.measurements) } : {}),
        aiStructuredSpec: data.aiStructuredSpec
      } });
      await addEvent(tx, 'request.submitted', request.id, [user.id], { title: request.title });
      return request;
    });
  }
  async mine(userId: string) { return this.db.request.findMany({ where: { customerId: userId }, include: { product: true, quotes: { include: { provider: { select: { displayName: true } } } }, escrow: true, dispute: true, qualityInspection: true }, orderBy: { createdAt: 'desc' }, take: 100 }); }
  async all() { return this.db.request.findMany({ include: { customer: { select: { email: true, displayName: true } }, quotes: { include: { provider: { select: { displayName: true } } } }, escrow: true, dispute: true, qualityInspection: true }, orderBy: { createdAt: 'desc' }, take: 100 }); }
  async opportunities(userId:string) {
    return this.db.request.findMany({where:{shareForQuotes:true,customerId:{not:userId},status:{in:['SUBMITTED','QUOTED']}},select:{id:true,title:true,gender:true,fulfillment:true,countryCode:true,governorate:true,status:true,createdAt:true},take:50,orderBy:{createdAt:'desc'}});
  }
  async assigned(userId:string) {
    const quotes=await this.db.quote.findMany({where:{providerId:userId,status:'ACCEPTED'},select:{request:{select:{id:true,title:true,status:true,countryCode:true,governorate:true}}},take:100,orderBy:{createdAt:'desc'}});
    return quotes.map(q=>q.request);
  }
  async reference(id:string,user:AuthUser) {
    await this.one(id,user);
    const r=await this.db.request.findUniqueOrThrow({where:{id},include:{quotes:true}});
    if(user.role==='PROVIDER' && !r.quotes.some(q=>q.id===r.acceptedQuoteId&&q.providerId===user.id))throw new ForbiddenException('Reference is only shared with the selected provider');
    if(!r.imageKey)throw new NotFoundException('No reference image');
    return this.media.readUrl(r.customerId,r.imageKey);
  }
  async one(id: string, user: AuthUser) {
    const r = await this.db.request.findUnique({ where: { id }, include: { quotes: true, escrow: true, dispute: true, qualityInspection: true } });
    if (!r) throw new NotFoundException();
    if (user.role === Role.CUSTOMER && r.customerId !== user.id) throw new ForbiddenException();
    if (user.role === Role.PROVIDER && r.acceptedQuoteId) {
      const accepted = await this.db.quote.findUnique({ where: { id: r.acceptedQuoteId } });
      if (accepted?.providerId !== user.id) throw new ForbiddenException('Provider not assigned');
    }
    if (user.role === Role.PROVIDER && !r.acceptedQuoteId && !r.shareForQuotes) throw new ForbiddenException('Private concierge request');
    if (user.role === Role.PROVIDER && !r.acceptedQuoteId) return { id: r.id, title: r.title, gender: r.gender, fulfillment: r.fulfillment, governorate: r.governorate, status: r.status, quotes: r.quotes.filter(q => q.providerId === user.id) };
    return { ...r, quotes: user.role === Role.PROVIDER ? r.quotes.filter(q => q.providerId === user.id) : r.quotes, measurements: r.measurements ? openMeasurements(r.measurements) : null };
  }
  async createQuote(id: string, user: AuthUser, body: unknown) {
    const data = parse(QuoteSchema, body);
    try { depositUsd(data.priceUsd,data.depositPercent); } catch { throw new BadRequestException('Deposit must be at least one cent'); }
    const providerId = user.role === Role.ADMIN && data.providerId ? data.providerId : user.id;
    const provider = await this.db.user.findUnique({ where: { id: providerId } });
    if (!provider || provider.disabledAt || provider.role !== Role.PROVIDER) throw new BadRequestException('Select a verified provider');
    return this.db.$transaction(async tx => {
      const request = await tx.request.findUnique({ where: { id } });
      if (!request) throw new NotFoundException();
      if (request.customerId === providerId) throw new ForbiddenException('Cannot quote your own request');
      if (user.role === Role.PROVIDER && !request.shareForQuotes) throw new ForbiddenException('Customer has not shared this request for provider quotes');
      if (!([RequestStatus.SUBMITTED, RequestStatus.QUOTED] as RequestStatus[]).includes(request.status)) throw new ConflictException('Quote window closed');
      const change = await tx.request.updateMany({ where: { id, status: { in: [RequestStatus.SUBMITTED, RequestStatus.QUOTED] } }, data: { status: RequestStatus.QUOTED } });
      if (change.count !== 1) throw new ConflictException('Quote window closed');
      const quote = await tx.quote.create({ data: { requestId: id, providerId, priceUsd: new Prisma.Decimal(data.priceUsd), depositPercent: data.depositPercent, estimatedDays: data.estimatedDays, notes: data.notes } });
      await addEvent(tx, 'quote.received', id, [request.customerId], { quoteId: quote.id, priceUsd: data.priceUsd });
      return quote;
    });
  }
  async acceptQuote(id: string, quoteId: string, customerId: string) {
    return this.db.$transaction(async tx => {
      const r = await tx.request.findUnique({ where: { id } });
      if (!r || r.customerId !== customerId) throw new NotFoundException();
      if (r.status !== RequestStatus.QUOTED) throw new ConflictException('Already accepted or not quoted');
      const quote = await tx.quote.findUnique({ where: { id: quoteId } });
      if (!quote || quote.requestId !== id || quote.status !== QuoteStatus.PENDING) throw new BadRequestException('Invalid quote');
      const change = await tx.request.updateMany({ where: { id, status: RequestStatus.QUOTED }, data: { status: RequestStatus.AWAITING_DEPOSIT, acceptedQuoteId: quote.id } });
      if (change.count !== 1) throw new ConflictException('Request was changed');
      await tx.quote.updateMany({ where: { requestId: id, id: { not: quote.id } }, data: { status: QuoteStatus.REJECTED } });
      await tx.quote.update({ where: { id: quote.id }, data: { status: QuoteStatus.ACCEPTED } });
      await addEvent(tx, 'quote.accepted', id, [customerId, quote.providerId], { quoteId: quote.id, depositPercent: quote.depositPercent });
      return { status: RequestStatus.AWAITING_DEPOSIT, acceptedQuoteId: quote.id };
    });
  }
  async updateStatus(id: string, body: unknown) {
    const { status } = parse(StatusSchema, body);
    const allowed: Partial<Record<RequestStatus, RequestStatus[]>> = {
      SUBMITTED: [RequestStatus.CANCELLED], QUOTED: [RequestStatus.CANCELLED],
      IN_PROGRESS: [RequestStatus.QC_PENDING], QC_PENDING: [RequestStatus.SHIPPED], SHIPPED: [RequestStatus.DELIVERED]
    };
    return this.db.$transaction(async tx => {
      const r = await tx.request.findUnique({ where: { id }, include: { quotes: true } });
      if (!r) throw new NotFoundException();
      if (!allowed[r.status]?.includes(status)) throw new ConflictException('Illegal lifecycle transition');
      if (r.status === RequestStatus.QC_PENDING && status === RequestStatus.SHIPPED) {
        const inspection = await tx.qualityInspection.findUnique({ where: { requestId: id } });
        if (!inspection?.specificationMatched || !inspection?.authenticityChecked) throw new ConflictException('Verified quality inspection is required before shipping');
      }
      const changed = await tx.request.updateMany({ where: { id, status: r.status }, data: { status } });
      if (changed.count !== 1) throw new ConflictException('Concurrent update');
      await addEvent(tx, 'request.status_changed', id, [r.customerId, ...r.quotes.map(q => q.providerId)], { status });
      return { id, status };
    });
  }
  async recordInspection(id: string, adminId: string, body: unknown) {
    const data = parse(QualityInspectionSchema, body);
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${id} FOR UPDATE`;
      const r = await tx.request.findUnique({ where: { id } });
      if (!r) throw new NotFoundException();
      if (r.status !== RequestStatus.QC_PENDING) throw new ConflictException('Request is not awaiting quality inspection');
      const inspection = await tx.qualityInspection.upsert({
        where: { requestId: id },
        create: { requestId: id, inspectedById: adminId, ...data },
        update: { inspectedById: adminId, ...data }
      });
      await addEvent(tx, 'request.quality_reviewed', id, [r.customerId], { specificationMatched: data.specificationMatched, authenticityChecked: data.authenticityChecked });
      return inspection;
    });
  }
  async getMeasurements(userId: string) { const result=await this.db.measurementProfile.findUnique({where:{userId}});return result ? {...result,values:openMeasurements(result.values)} : null; }
  saveMeasurements(userId: string, data: unknown) { const values = parse(MeasurementSchema, data); return this.db.measurementProfile.upsert({ where: { userId }, create: { userId, values: sealMeasurements(values) }, update: { values: sealMeasurements(values) } }); }
  async deleteMeasurements(userId: string) { await this.db.measurementProfile.deleteMany({ where: { userId } }); return { ok: true }; }
}
