import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
const Identity = z.object({
  subject:z.string().regex(/^(staff|customer):[a-f0-9]{24}$/), email:z.string().email().max(255),
  displayName:z.string().max(160),companyId:z.string().regex(/^[a-f0-9]{24}$/).nullable(),role:z.enum(['CUSTOMER','PROVIDER','ADMIN'])
}).strict();
export type LegacyIdentity=z.infer<typeof Identity>;
@Injectable()
export class LegacyIdentityService {
  private origin() {
    if(process.env.HIGHSTYLE_BRIDGE_ENABLED!=='true')throw new ServiceUnavailableException('HighStyle bridge disabled');
    const value=process.env.HIGHSTYLE_API_ORIGIN||'http://127.0.0.1:2024';
    const url=new URL(value);
    if(url.origin!==value||url.username||url.password||!['http:','https:'].includes(url.protocol))throw new Error('Invalid fixed HighStyle origin');
    if(process.env.LOCAL_ONLY==='true'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error('Local bridge refuses a remote host');
    if(process.env.LOCAL_ONLY!=='true'&&url.protocol!=='https:')throw new Error('Remote bridge requires HTTPS');
    return value;
  }
  async verify(token:unknown):Promise<LegacyIdentity>{
    if(typeof token!=='string'||token.length>8192||!token)throw new UnauthorizedException('Sign in to HighStyle first');
    let response:Response;
    try {response=await fetch(`${this.origin()}/integrations/maison/session`,{headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(5000)});}
    catch {throw new ServiceUnavailableException('Local HighStyle API is unavailable');}
    if(!response.ok)throw new UnauthorizedException('HighStyle session not accepted');
    const text=await response.text();if(text.length>16384)throw new UnauthorizedException('Invalid identity response');
    const result=Identity.safeParse(JSON.parse(text));
    if(!result.success)throw new UnauthorizedException('Invalid identity contract');
    return result.data;
  }
  async graphql(token:unknown,query:string,variables:Record<string,unknown>):Promise<any>{
    await this.verify(token);
    const response=await fetch(`${this.origin()}/graphql`,{method:'POST',headers:{'Content-Type':'application/json','Apollo-Require-Preflight':'true',Authorization:`Bearer ${token}`},body:JSON.stringify({query,variables}),redirect:'error',signal:AbortSignal.timeout(15000)});
    const text=await response.text();if(!response.ok||text.length>1_000_000)throw new ServiceUnavailableException('HighStyle GraphQL unavailable');
    const result=JSON.parse(text);if(result.errors||!result.data)throw new ServiceUnavailableException('HighStyle rejected the operation');
    return result.data;
  }
  async publishProduct(token:unknown, input:Record<string,unknown>, image?:Uint8Array) {
    await this.verify(token);
    const query='mutation($input:PhysicalProductInput,$images:[Upload]){createPhysicalProduct(input:$input,images:$images){id SKU}}';
    if(!image) return this.graphql(token,query,{input,images:[]});
    const form=new FormData();
    form.set('operations',JSON.stringify({query,variables:{input,images:[null]}}));
    form.set('map',JSON.stringify({'0':['variables.images.0']}));
    // Buffer is copied to a standard ArrayBuffer for consistent DOM/Node Blob types.
    form.set('0',new Blob([Uint8Array.from(image).buffer],{type:'image/webp'}),'product.webp');
    const response=await fetch(`${this.origin()}/graphql`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Apollo-Require-Preflight':'true'},body:form,redirect:'error',signal:AbortSignal.timeout(20000)});
    const text=await response.text();
    if(!response.ok||text.length>1_000_000) throw new ServiceUnavailableException('HighStyle upload unavailable');
    const result=JSON.parse(text);
    if(result.errors||!result.data) throw new ServiceUnavailableException('HighStyle rejected the product or its image');
    return result.data;
  }
  async catalog(search=''){
    const query='query($search:String){physicalProducts(search:$search,pagination:{page:1,limit:48}){products{id title description price sizes colors stockQuantity availableQuantity images status} total}}';
    try {
      const response=await fetch(`${this.origin()}/graphql`,{method:'POST',headers:{'Content-Type':'application/json','Apollo-Require-Preflight':'true'},body:JSON.stringify({query,variables:{search:search.slice(0,100)}}),redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw new Error('upstream unavailable');
      const text=await response.text();if(text.length>1_000_000)throw new Error('upstream response too large');
      const data=JSON.parse(text);if(data.errors||!data.data?.physicalProducts)throw new Error('upstream query error');
      return {source:'highstyle-mongodb',...data.data.physicalProducts};
    } catch {throw new ServiceUnavailableException('HighStyle catalog unavailable; existing checkout is not replaced');}
  }
}
