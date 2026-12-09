import { Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Req, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { Role, Prisma } from '@prisma/client';
import { z } from 'zod';
import { Gender, Fulfillment, MoneyString } from '@maison/contracts';
import { DbService } from '../common/shared.module';
import { LegacyIdentityService } from '../common/legacy-identity.service';
import { parse } from '../common/validation';
import { addEvent } from '../common/outbox';
import { IamModule } from '../iam/iam.module';
import { JwtAuthGuard, Roles, RolesGuard } from '../iam/jwt.strategy';
import type { AuthedRequest, AuthUser } from '../common/request-user';
import { RequestsModule } from '../requests/requests.module';
import { AiIntakeService } from '../requests/ai-intake.service';
import { MediaModule } from '../media/media.module';
import { MediaService } from '../media/media.service';
export const DraftInput=z.object({title:z.string().trim().min(3).max(120),description:z.string().trim().min(10).max(2000),gender:Gender,fulfillment:Fulfillment,fabricPreference:z.string().max(120).optional(),colorPreference:z.string().max(80).optional(),imageKey:z.string().max(300).optional()}).strict();
const ReviewInput=z.object({version:z.number().int().positive(),factsConfirmed:z.literal(true),input:DraftInput}).strict();
const PublishInput=z.object({version:z.number().int().positive(),category:z.string().regex(/^[a-f0-9]{24}$/i),subcategory:z.string().regex(/^[a-f0-9]{24}$/i),price:MoneyString.refine(v=>Number(v)>0&&Number(v)<=1_000_000),stockQuantity:z.number().int().min(0).max(1_000_000),sizes:z.array(z.string().trim().min(1).max(30)).max(30),colors:z.array(z.string().trim().min(1).max(40)).max(30)}).strict();
@Injectable()
export class MerchantService {
  constructor(private db:DbService, private ai:AiIntakeService, private media:MediaService, private legacy:LegacyIdentityService){}
  list(user:AuthUser){return this.db.productDraft.findMany({where:{ownerId:user.id},orderBy:{createdAt:'desc'},take:100});}
  async create(user:AuthUser,body:unknown){
    const input=parse(DraftInput,body);
    const reference=input.imageKey ? await this.media.verifiedBytes(user.id,input.imageKey) : undefined;
    const {spec,source}=await this.ai.structure({description:input.description,gender:input.gender,fulfillment:input.fulfillment,fabricPreference:input.fabricPreference,colorPreference:input.colorPreference}, user.id, reference);
    const profile=await this.db.user.findUniqueOrThrow({where:{id:user.id}});
    return this.db.$transaction(async tx=>{
      const draft=await tx.productDraft.create({data:{ownerId:user.id,companyId:profile.externalCompanyId,spec:{input,aiStructuredSpec:spec},aiSource:source}});
      await addEvent(tx,'merchant.draft_created',draft.id,[user.id],{source});return draft;
    });
  }
  async review(user:AuthUser,id:string,body:unknown){
    const data=parse(ReviewInput,body);
    if(data.input.imageKey)await this.media.validateOwnedImage(user.id,data.input.imageKey);
    return this.db.$transaction(async tx=>{
      const draft=await tx.productDraft.findFirst({where:{id,ownerId:user.id}});if(!draft)throw new NotFoundException();
      const old=draft.spec as {aiStructuredSpec:Prisma.JsonValue};
      const changed=await tx.productDraft.updateMany({where:{id,ownerId:user.id,version:data.version,status:{in:['DRAFT','REVIEWED']}},data:{spec:{input:data.input,aiStructuredSpec:old.aiStructuredSpec} as Prisma.InputJsonValue,status:'REVIEWED',reviewedAt:new Date(),reviewedBy:user.id,version:{increment:1}}});
      if(changed.count!==1)throw new ConflictException('Draft changed; reload before reviewing');
      await addEvent(tx,'merchant.draft_reviewed',id,[user.id]);return tx.productDraft.findUniqueOrThrow({where:{id}});
    });
  }
  async publish(user:AuthUser,id:string,token:unknown,body:unknown){
    const data=parse(PublishInput,body);
    const identity=await this.legacy.verify(token);
    const owner=await this.db.user.findUniqueOrThrow({where:{id:user.id}});
    const draft=await this.db.productDraft.findFirst({where:{id,ownerId:user.id}});if(!draft)throw new NotFoundException();
    if(!owner.externalSubject||identity.subject!==owner.externalSubject||!identity.companyId||identity.companyId!==draft.companyId)throw new ConflictException('Reconnect with the same verified HighStyle merchant');
    if(draft.status==='PUBLISHED')return draft;
    const input=parse(DraftInput,(draft.spec as {input:unknown}).input);
    if(input.fulfillment!=='READY_TO_SHIP')throw new ConflictException('Import and bespoke requests use the Concierge quote lifecycle, not legacy stock checkout');
    const sku=`MD-${id}`,marker=`maison-draft:${id}`;
    // Recover a prior successful external write, never blindly create a duplicate after a timeout.
    const existing=await this.legacy.graphql(token,'query($q:String){merchantPhysicalProducts(search:$q,pagination:{page:1,limit:100}){products{id SKU tags} total}}',{q:sku});
    const match=existing.merchantPhysicalProducts?.products?.find((p:{id:string;SKU:string;tags:string[]})=>p.SKU===sku&&p.tags?.includes(marker));
    if(match){await this.db.productDraft.update({where:{id},data:{status:'PUBLISHED',legacyProductId:match.id}});return {id,status:'PUBLISHED',legacyProductId:match.id};}
    if(draft.status==='PUBLISHING')throw new ConflictException('Publication outcome is not yet confirmed. Check HighStyle before retrying; no duplicate is created.');
    const image=input.imageKey ? await this.media.verifiedBytes(user.id,input.imageKey) : undefined;
    const claimed=await this.db.productDraft.updateMany({where:{id,ownerId:user.id,status:'REVIEWED',version:data.version},data:{status:'PUBLISHING'}});
    if(claimed.count!==1)throw new ConflictException('Review the current draft before publishing');
    const nativeInput={title:input.title,description:input.description,SKU:sku,category:data.category,subcategory:data.subcategory,price:Number(data.price),discount:0,stockQuantity:data.stockQuantity,metaTitle:input.title,metaDescription:input.description.slice(0,160),colors:data.colors,sizes:data.sizes,tags:[marker],status:data.stockQuantity>0?'Available':'Unavailable'};
    try {
      const result=await this.legacy.publishProduct(token,nativeInput,image);
      const product=result.createPhysicalProduct;if(!product?.id)throw new Error('No publication id');
      return this.db.$transaction(async tx=>{const out=await tx.productDraft.update({where:{id},data:{status:'PUBLISHED',legacyProductId:product.id}});await addEvent(tx,'merchant.published_to_highstyle',id,[user.id],{legacyProductId:product.id});return out;});
    } catch {throw new ServiceUnavailableException('HighStyle publication outcome requires reconciliation. Draft is retained as PUBLISHING; retry performs a lookup, not another write.');}
  }
}
@Controller('merchant') @UseGuards(JwtAuthGuard,RolesGuard) @Roles(Role.PROVIDER,Role.ADMIN)
export class MerchantController {
  constructor(private service:MerchantService){}
  @Get('drafts') list(@Req()req:AuthedRequest){return this.service.list(req.user);}
  @Post('drafts') create(@Req()req:AuthedRequest,@Body()body:unknown){return this.service.create(req.user,body);}
  @Post('drafts/:id/review') review(@Req()req:AuthedRequest,@Param('id')id:string,@Body()body:unknown){return this.service.review(req.user,id,body);}
  @Post('drafts/:id/publish') publish(@Req()req:AuthedRequest,@Param('id')id:string,@Body()body:unknown){return this.service.publish(req.user,id,req.cookies?.token,body);}
}
@Module({imports:[IamModule,RequestsModule,MediaModule],providers:[MerchantService],controllers:[MerchantController]})
export class MerchantModule{}
