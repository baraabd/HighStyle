import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { PresignSchema } from '@maison/contracts';
import { parse } from '../common/validation';
import { DbService } from '../common/shared.module';
const MAX=8_000_000;
export function detectImage(bytes:Uint8Array):'image/png'|'image/jpeg'|'image/webp'|null {
  const b=Buffer.from(bytes);
  if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
  if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';
  return null;
}
@Injectable()
export class MediaService {
  private readonly bucket=process.env.S3_BUCKET||'highstyle-local-media';
  private readonly client:S3Client;
  private readonly publicClient:S3Client;
  constructor(private readonly db:DbService){
    const endpoint=process.env.S3_ENDPOINT||'http://127.0.0.1:59000';
    if(!process.env.S3_ACCESS_KEY||!process.env.S3_SECRET_KEY)throw new Error('S3 credentials missing; run maison:setup');
    const config={region:process.env.S3_REGION||'us-east-1',credentials:{accessKeyId:process.env.S3_ACCESS_KEY,secretAccessKey:process.env.S3_SECRET_KEY},forcePathStyle:process.env.S3_FORCE_PATH_STYLE!=='false'};
    this.client=new S3Client({...config,endpoint});
    this.publicClient=new S3Client({...config,endpoint:process.env.S3_PUBLIC_ENDPOINT||endpoint});
  }
  async presign(userId:string,body:unknown){
    const data=parse(PresignSchema,body),id=randomUUID();
    const uploadKey=`tmp/${userId}/${id}`,key=`users/${userId}/inspirations/${id}.webp`;
    await this.db.mediaAsset.create({data:{ownerId:userId,key,uploadKey,expectedSize:data.sizeBytes,expectedMime:data.mimeType}});
    const url=await getSignedUrl(this.publicClient,new PutObjectCommand({Bucket:this.bucket,Key:uploadKey,ContentType:data.mimeType,ContentLength:data.sizeBytes}),{expiresIn:180});
    // Only the temporary key is ever writable via a signed browser URL.
    return {url,key,expiresInSeconds:180,headers:{'Content-Type':data.mimeType}};
  }
  async validateOwnedImage(userId:string,key:string){
    if(!/^users\/[^/]+\/inspirations\/[0-9a-f-]{36}\.webp$/.test(key)||!key.startsWith(`users/${userId}/`))throw new ForbiddenException('Image does not belong to user');
    await this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "MediaAsset" WHERE "key"=${key} FOR UPDATE`;
      const asset=await tx.mediaAsset.findUnique({where:{key}});
      if(!asset||asset.ownerId!==userId)throw new ForbiddenException('Image ownership not found');
      if(asset.verifiedAt)return;
      let bytes:Buffer;
      try {
        const object=await this.client.send(new GetObjectCommand({Bucket:this.bucket,Key:asset.uploadKey}));
        if(!object.Body||!object.ContentLength||object.ContentLength>MAX||object.ContentLength!==asset.expectedSize)throw new Error('size mismatch');
        const chunks:Buffer[]=[];let total=0;
        for await(const part of object.Body as AsyncIterable<Uint8Array>){const buf=Buffer.from(part);total+=buf.length;if(total>MAX)throw new Error('too large');chunks.push(buf);}
        bytes=Buffer.concat(chunks);
        if(bytes.length!==asset.expectedSize||detectImage(bytes)!==asset.expectedMime)throw new Error('invalid image signature');
        // Decode and re-encode, drop EXIF/location metadata and reject decompression bombs.
        const safe=await sharp(bytes,{limitInputPixels:20_000_000,animated:false,failOn:'error'}).rotate().resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).webp({quality:86}).toBuffer();
        await this.client.send(new PutObjectCommand({Bucket:this.bucket,Key:key,Body:safe,ContentType:'image/webp',CacheControl:'private, max-age=300'}));
      } catch {throw new BadRequestException('Upload missing, invalid, oversized, or not a supported image');}
      await tx.mediaAsset.update({where:{id:asset.id},data:{verifiedAt:new Date()}});
    },{timeout:30000,maxWait:10000});
    // tmp/ objects expire through the bucket lifecycle; no delete of shared final assets.
  }
  async verifiedBytes(userId:string,key:string):Promise<Uint8Array> {
    await this.validateOwnedImage(userId,key);
    const object=await this.client.send(new GetObjectCommand({Bucket:this.bucket,Key:key}));
    if(!object.Body || !object.ContentLength || object.ContentLength>MAX)throw new BadRequestException('Verified asset unavailable');
    const chunks:Buffer[]=[];let total=0;
    for await(const part of object.Body as AsyncIterable<Uint8Array>){total+=part.length;if(total>MAX)throw new BadRequestException('Asset exceeds size limit');chunks.push(Buffer.from(part));}
    return Buffer.concat(chunks);
  }
  async readUrl(userId:string,key:string){await this.validateOwnedImage(userId,key);return {url:await getSignedUrl(this.publicClient,new GetObjectCommand({Bucket:this.bucket,Key:key}),{expiresIn:300})};}
}
