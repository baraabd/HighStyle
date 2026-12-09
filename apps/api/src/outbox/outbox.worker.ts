import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DbService } from '../common/shared.module';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { NotificationsService } from '../notifications/notifications.service';
@Injectable()
export class OutboxWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private logger=new Logger(OutboxWorker.name);
  private timer?: ReturnType<typeof setInterval>;
  private running=false;
  constructor(private db:DbService, private realtime:RealtimeGateway, private notifications:NotificationsService) {}
  onApplicationBootstrap(){if(process.env.OUTBOX_WORKER_DISABLED==='true'&&process.env.NODE_ENV==='test')return;this.timer=setInterval(()=>void this.tick(),2000);this.timer.unref();}
  onApplicationShutdown(){if(this.timer)clearInterval(this.timer);}
  async tick(){
    if(this.running)return;this.running=true;
    const token=randomUUID();
    try {
      const claimed=await this.db.$transaction(async tx=>{
        const rows=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "OutboxEvent"
          WHERE ("status"='PENDING' AND "availableAt"<=NOW())
             OR ("status"='PROCESSING' AND "lockedAt"<NOW()-INTERVAL '2 minutes')
          ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED`;
        if(!rows[0])return null;
        return tx.outboxEvent.update({where:{id:rows[0].id},data:{status:'PROCESSING',lockedAt:new Date(),lockedBy:token,attempts:{increment:1}}});
      });
      if(!claimed)return;
      const owned={id:claimed.id,status:'PROCESSING' as const,lockedBy:token};
      try {
        const payload=claimed.payload as {recipients?:string[];details?:Record<string,unknown>};
        const recipients=[...new Set(payload.recipients||[])].slice(0,100);
        this.realtime.notifyAdmin(claimed.topic,claimed.aggregateId);
        for(const userId of recipients){
          const lease=await this.db.outboxEvent.updateMany({where:owned,data:{lockedAt:new Date()}});
          if(lease.count!==1)throw new Error('lease lost');
          this.realtime.notify(userId,claimed.topic,{eventId:claimed.id,aggregateId:claimed.aggregateId,...payload.details});
          await this.notifications.deliver(claimed.id,userId,'HighStyle Concierge',`${claimed.topic}: ${claimed.aggregateId}`);
        }
        await this.db.outboxEvent.updateMany({where:owned,data:{status:'DONE',processedAt:new Date(),lockedAt:null,lockedBy:null,lastError:null}});
      } catch {
        await this.db.outboxEvent.updateMany({where:owned,data:{status:claimed.attempts>=8?'FAILED':'PENDING',availableAt:new Date(Date.now()+Math.min(900,2**claimed.attempts*2)*1000),lockedAt:null,lockedBy:null,lastError:'delivery_failed'}});
        this.logger.warn(`Outbox retry scheduled: ${claimed.id}`);
      }
    } catch {this.logger.error('Outbox database operation failed');}
    finally {this.running=false;}
  }
}
