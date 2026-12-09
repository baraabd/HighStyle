import { Injectable } from '@nestjs/common';
import { WebSocketGateway, WebSocketServer, OnGatewayConnection } from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { DbService } from '../common/shared.module';
import { LegacyIdentityService } from '../common/legacy-identity.service';
const origins=()=>[process.env.APP_ORIGIN||'http://localhost:5173',process.env.ADMIN_ORIGIN||'http://localhost:5174',process.env.GATEWAY_ORIGIN||'http://localhost:8080'];
@WebSocketGateway({path:'/ws',cors:{origin:origins(),credentials:true}})
@Injectable()
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer() server!:Server;
  constructor(private jwt:JwtService,private db:DbService,private legacy:LegacyIdentityService){}
  async handleConnection(socket:Socket){
    try {
      if(!socket.handshake.headers.origin||!origins().includes(socket.handshake.headers.origin))throw new Error('Origin rejected');
      const cookies=Object.fromEntries((socket.handshake.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.includes('=')).map(x=>{const i=x.indexOf('=');return [x.slice(0,i),decodeURIComponent(x.slice(i+1))];}));
      if(!cookies.access_token)throw new Error('Session required');
      const claims=await this.jwt.verifyAsync<{sub:string;sid:string;typ:string;exp:number}>(cookies.access_token,{secret:process.env.JWT_ACCESS_SECRET,algorithms:['HS256']});
      if(claims.typ!=='access'||!claims.exp||claims.exp*1000<=Date.now())throw new Error('Expired');
      let initialRole='';
      const verify=async()=>{
        const session=await this.db.refreshSession.findUnique({where:{id:claims.sid},include:{user:true}});
        if(!session||session.userId!==claims.sub||session.revokedAt||session.expiresAt<new Date()||session.user.disabledAt)throw new Error('Revoked');
        if(initialRole&&session.user.role!==initialRole)throw new Error('Role changed');
        if(session.user.externalSubject){
          const authority=await this.legacy.verify(cookies.token);
          if(authority.subject!==session.user.externalSubject||authority.role!==session.user.role||authority.companyId!==session.user.externalCompanyId)throw new Error('Legacy membership changed');
        }
        return session.user.role;
      };
      initialRole=await verify();
      await socket.join(`user:${claims.sub}`);
      if(initialRole==='ADMIN')await socket.join('admin');
      const expiry=setTimeout(()=>socket.disconnect(true),claims.exp*1000-Date.now());
      let pending=false;
      const timer=setInterval(()=>{if(pending)return;pending=true;void verify().catch(()=>socket.disconnect(true)).finally(()=>{pending=false;});},30000);
      expiry.unref();timer.unref();socket.on('disconnect',()=>{clearTimeout(expiry);clearInterval(timer);});
    } catch {socket.disconnect(true);}
  }
  notify(userId:string,topic:string,payload:unknown){this.server?.to(`user:${userId}`).emit('request:update',{topic,payload});}
  notifyAdmin(topic:string,aggregateId:string){this.server?.to('admin').emit('request:update',{topic,payload:{aggregateId}});}
}
