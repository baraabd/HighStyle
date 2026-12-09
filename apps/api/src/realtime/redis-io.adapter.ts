import { IoAdapter } from '@nestjs/platform-socket.io';
import type { INestApplication } from '@nestjs/common';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server, ServerOptions } from 'socket.io';
import Redis from 'ioredis';
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor?:ReturnType<typeof createAdapter>;
  private pub?:Redis;
  private sub?:Redis;
  constructor(app:INestApplication){super(app);}
  async connectToRedis(){
    if(!process.env.REDIS_URL)throw new Error('REDIS_URL required');
    this.pub=new Redis(process.env.REDIS_URL,{maxRetriesPerRequest:1,connectTimeout:5000});
    this.sub=this.pub.duplicate();
    await Promise.all([this.pub.ping(),this.sub.ping()]);
    this.adapterConstructor=createAdapter(this.pub,this.sub);
  }
  createIOServer(port:number,options?:ServerOptions){
    const server=super.createIOServer(port,options);
    if(this.adapterConstructor)server.adapter(this.adapterConstructor);
    return server;
  }
  async close(server:Server){
    await super.close(server);
    this.disconnectRedis();
  }
  disconnectRedis(){this.pub?.disconnect();this.sub?.disconnect();}
}
