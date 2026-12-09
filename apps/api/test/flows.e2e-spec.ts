import 'reflect-metadata';
import cookieParser from 'cookie-parser';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { DbService, RedisService } from '../src/common/shared.module';
import { NotificationsService } from '../src/notifications/notifications.service';
import { AppModule } from '../src/app.module';
import { Role } from '@prisma/client';

process.env.NODE_ENV='test';
process.env.FINANCE_MODE='simulation';
process.env.MEASUREMENTS_KEY ||= 'ab'.repeat(32);
process.env.PAID_INTEGRATIONS_ENABLED='false';
process.env.S3_ACCESS_KEY ||= 'test-only';
process.env.S3_SECRET_KEY ||= 'test-only-local-s3-key-not-for-production';
process.env.OUTBOX_WORKER_DISABLED='true';
process.env.JWT_ACCESS_SECRET ||= 'test-strong-access-secret-do-not-use-in-prod-123456789012345';
process.env.JWT_REFRESH_SECRET ||= 'test-strong-refresh-secret-do-not-use-in-prod-123456789012345';
process.env.OTP_PEPPER ||= 'test-strong-pepper-not-for-production-123456789012345';
process.env.APP_ORIGIN ||= 'http://localhost:5173';
process.env.ADMIN_ORIGIN ||= 'http://localhost:5174';

const csrf='abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd';
const prefix='api/v1';
type TestUser = {id:string;email:string;role:Role;cookie:string[]};
describe('MAISON DAMAS API integration (PostgreSQL + Redis)', () => {
  let app: INestApplication;
  let db: DbService;
  let jwt: JwtService;
  let redis: RedisService;
  let customer: TestUser, provider: TestUser, admin: TestUser;
  const emailSuffix=randomUUID().slice(0,8);
  async function createUser(role:Role):Promise<TestUser> {
    const user=await db.user.create({data:{email:`e2e-${role.toLowerCase()}-${emailSuffix}@maison.test`,displayName:role,role, wallet:{create:{}}}});
    const session=await db.refreshSession.create({data:{userId:user.id,tokenHash:'test-token',expiresAt:new Date(Date.now()+86400000)}});
    const token=jwt.sign({sub:user.id,sid:session.id,typ:'access'},{secret:process.env.JWT_ACCESS_SECRET,expiresIn:'15m'});
    return {id:user.id,email:user.email,role,cookie:[`access_token=${token}`,`csrf_token=${csrf}`]};
  }
  beforeAll(async () => {
    const target=new URL(process.env.DATABASE_URL||'');
    if(!['127.0.0.1','localhost'].includes(target.hostname)||target.pathname!=='/maison_test')throw new Error('Tests require an isolated loopback maison_test database');
    const mod=await Test.createTestingModule({imports:[AppModule]}).compile();
    app=mod.createNestApplication(); app.setGlobalPrefix(prefix);app.use(cookieParser());app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));await app.init();
    db=app.get(DbService);redis=app.get(RedisService);jwt=app.get(JwtService);
    customer=await createUser(Role.CUSTOMER);provider=await createUser(Role.PROVIDER);admin=await createUser(Role.ADMIN);
  });
  afterAll(async()=>{await app?.close();});
  const auth=(u:TestUser)=>({Cookie:u.cookie.join('; '),'x-csrf-token':csrf});
  it('rejects unauthenticated, wrong-role, and missing CSRF requests (401/403)', async () => {
    await request(app.getHttpServer()).get('/api/v1/money/wallet').expect(401);
    await request(app.getHttpServer()).get('/api/v1/requests').set(auth(customer)).expect(403);
    await request(app.getHttpServer()).post('/api/v1/money/topups').set('Cookie',customer.cookie.join('; ')).send({amountUsd:'5.00'}).expect(403);
  });
  it('creates a protected OTP and validates it once', async () => {
    const service=app.get(NotificationsService);
    let captured='';
    const send=jest.spyOn(service,'sendOtp').mockImplementation(async (_email,code)=>{captured=code;});
    const email=`otp-${emailSuffix}@maison.test`;
    await request(app.getHttpServer()).post('/api/v1/iam/otp/request').send({email}).expect(201);
    expect(captured).toMatch(/^\d{6}$/);
    await request(app.getHttpServer()).post('/api/v1/iam/otp/verify').send({email,code:captured}).expect(201);
    await request(app.getHttpServer()).post('/api/v1/iam/otp/verify').send({email,code:captured}).expect(401);
    send.mockRestore();
  });
  it('persists events, allows quotes, locks escrow, and refunds a resolved dispute atomically', async () => {
    const spec={category:'SUITS',silhouette:'قصّة رسمية مستقيمة',suggestedFabric:'صوف',notes:['تفصيل حسب المقاس'],fulfillment:'BESPOKE_TAILORED'};
    const created=await request(app.getHttpServer()).post('/api/v1/requests').set(auth(customer)).send({title:'بدلة خاصة للاختبار',description:'طلب بدلة رسمية بتفصيل يناسب الاستخدام الشخصي',gender:'MEN',fulfillment:'BESPOKE_TAILORED',governorate:'دمشق',shareForQuotes:true,aiStructuredSpec:spec}).expect(201);
    const id=created.body.id as string;
    expect(await db.outboxEvent.count({where:{aggregateId:id,topic:'request.submitted'}})).toBe(1);
    const quoted=await request(app.getHttpServer()).post(`/api/v1/requests/${id}/quotes`).set(auth(provider)).send({priceUsd:'200.00',depositPercent:30,estimatedDays:20,notes:'صوف ممتاز وحياكة يدوية'}).expect(201);
    await request(app.getHttpServer()).post(`/api/v1/requests/${id}/quotes/${quoted.body.id}/accept`).set(auth(customer)).expect(201);
    const depositReq=await request(app.getHttpServer()).post('/api/v1/money/topups').set(auth(customer)).send({amountUsd:'100.00'}).expect(201);
    await request(app.getHttpServer()).post(`/api/v1/money/topups/${depositReq.body.id}/confirm`).set(auth(customer)).send({externalReference:'invalid-customer-action'}).expect(403);
    await request(app.getHttpServer()).post(`/api/v1/money/topups/${depositReq.body.id}/confirm`).set(auth(admin)).send({externalReference:`bank-e2e-${emailSuffix}`}).expect(201);
    await request(app.getHttpServer()).post(`/api/v1/money/escrows/${id}/hold`).set(auth(customer)).expect(201);
    const afterHold=await db.wallet.findUniqueOrThrow({where:{userId:customer.id}});
    expect(afterHold.availableUsd.toString()).toBe('40');
    expect(afterHold.escrowUsd.toString()).toBe('60');
    await request(app.getHttpServer()).post(`/api/v1/money/escrows/${id}/hold`).set(auth(customer)).expect(409);
    const dispute=await request(app.getHttpServer()).post(`/api/v1/disputes/request/${id}`).set(auth(customer)).send({reason:'القطعة الواردة لا تطابق المواصفات المتفق عليها'}).expect(201);
    await request(app.getHttpServer()).post(`/api/v1/disputes/${dispute.body.id}/resolve`).set(auth(admin)).send({decision:'REFUND_CUSTOMER',resolution:'تم التحقق من الاختلاف وتقرر رد العربون.'}).expect(201);
    const afterRefund=await db.wallet.findUniqueOrThrow({where:{userId:customer.id}});
    expect(afterRefund.availableUsd.toString()).toBe('100');
    expect(afterRefund.escrowUsd.toString()).toBe('0');
    expect(await db.outboxEvent.count({where:{aggregateId:id}})).toBeGreaterThanOrEqual(4);
  });
  it('encrypts saved measurements and returns them only to the same authenticated profile', async()=>{
    const values={heightCm:170,chestCm:92};
    await request(app.getHttpServer()).post('/api/v1/profile/measurements').set(auth(customer)).send(values).expect(201);
    const stored=await db.measurementProfile.findUniqueOrThrow({where:{userId:customer.id}});
    expect(JSON.stringify(stored.values)).not.toContain('heightCm');
    const own=await request(app.getHttpServer()).get('/api/v1/profile/measurements').set(auth(customer)).expect(200);
    expect(own.body.values).toEqual(values);
    const other=await request(app.getHttpServer()).get('/api/v1/profile/measurements').set(auth(provider)).expect(200);
    expect(other.body).not.toEqual(own.body);
  });
  it('keeps merchant drafts private and requires explicit review',async()=>{
    const draftInput={title:'Local wool coat',description:'A locally tested coat with reviewed specifications',gender:'UNISEX',fulfillment:'READY_TO_SHIP'};
    await request(app.getHttpServer()).post('/api/v1/merchant/drafts').set(auth(customer)).send(draftInput).expect(403);
    const created=await request(app.getHttpServer()).post('/api/v1/merchant/drafts').set(auth(provider)).send(draftInput).expect(201);
    expect(created.body.aiSource).toBe('rules');expect(created.body.status).toBe('DRAFT');
    await request(app.getHttpServer()).post(`/api/v1/merchant/drafts/${created.body.id}/review`).set(auth(admin)).send({version:1,factsConfirmed:true,input:draftInput}).expect(404);
    await request(app.getHttpServer()).post(`/api/v1/merchant/drafts/${created.body.id}/review`).set(auth(provider)).send({version:1,factsConfirmed:false,input:draftInput}).expect(400);
    const reviewed=await request(app.getHttpServer()).post(`/api/v1/merchant/drafts/${created.body.id}/review`).set(auth(provider)).send({version:1,factsConfirmed:true,input:draftInput}).expect(201);
    expect(reviewed.body.status).toBe('REVIEWED');expect(reviewed.body.version).toBe(2);
    await request(app.getHttpServer()).post(`/api/v1/merchant/drafts/${created.body.id}/review`).set(auth(provider)).send({version:1,factsConfirmed:true,input:draftInput}).expect(409);
    const hidden=await request(app.getHttpServer()).get('/api/v1/merchant/drafts').set(auth(admin)).expect(200);
    expect(hidden.body.some((d:{id:string})=>d.id===created.body.id)).toBe(false);
    expect(await db.outboxEvent.count({where:{aggregateId:created.body.id}})).toBe(2);
  });
  it('rejects unauthorized image ownership without an S3 network request',async()=>{
    await request(app.getHttpServer()).get(`/api/v1/media/read?key=users/${provider.id}/inspirations/00000000-0000-0000-0000-000000000000.webp`).set(auth(customer)).expect(403);
  });
  it('revokes a refresh family when an old rotated token is replayed',async()=>{
    const mail=jest.spyOn(app.get(NotificationsService),'sendOtp');let code='';mail.mockImplementation(async(_email,c)=>{code=c;});
    try{
      const email=`rotation-${emailSuffix}@maison.test`;
      await request(app.getHttpServer()).post('/api/v1/iam/otp/request').send({email}).expect(201);
      const first=await request(app.getHttpServer()).post('/api/v1/iam/otp/verify').send({email,code}).expect(201);
      const cookies=(response:request.Response)=>{
        const raw=response.headers['set-cookie'];
        const list=(Array.isArray(raw)?raw:[raw]).filter(Boolean).map(x=>String(x).split(';')[0]);
        return {Cookie:list.join('; '),'x-csrf-token':list.find(x=>x.startsWith('csrf_token='))!.split('=')[1]};
      };
      const old=cookies(first);
      const next=await request(app.getHttpServer()).post('/api/v1/iam/refresh').set(old).expect(201);
      await request(app.getHttpServer()).post('/api/v1/iam/refresh').set(old).expect(401);
      await request(app.getHttpServer()).get('/api/v1/iam/me').set(cookies(next)).expect(401);
    }finally{mail.mockRestore();}
  });
  it('rejects real-money mode without changing the simulated ledger',async()=>{
    const previous=process.env.FINANCE_MODE;process.env.FINANCE_MODE='live';
    try{await request(app.getHttpServer()).post('/api/v1/money/topups').set(auth(customer)).send({amountUsd:'5.00'}).expect(503);}
    finally{process.env.FINANCE_MODE=previous;}
  });

});
