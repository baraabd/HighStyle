import 'reflect-metadata';
import './common/load-env';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { json, urlencoded } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './realtime/redis-io.adapter';
import { httpRequests } from './metrics/metrics.controller';

async function bootstrap() {
  if (process.env.NODE_ENV === 'production') {
    for (const key of ['DATABASE_URL','REDIS_URL','JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','OTP_PEPPER','APP_ORIGIN','ADMIN_ORIGIN','SMTP_HOST','S3_BUCKET']) {
      if (!process.env[key] || process.env[key]!.length < (key.includes('SECRET') || key === 'OTP_PEPPER' ? 32 : 1)) throw new Error(`Missing/unsafe env ${key}`);
    }
  }
  if(!/^[a-f0-9]{64}$/i.test(process.env.MEASUREMENTS_KEY||'')) throw new Error('MEASUREMENTS_KEY must be 32 random bytes in hex');
  const app = await NestFactory.create(AppModule, { bufferLogs: true, bodyParser: false });
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.use(helmet());
  app.use(json({ limit: '128kb' }));
  app.use(urlencoded({ extended: false, limit: '128kb' }));
  app.enableCors({ origin: [process.env.APP_ORIGIN || 'http://localhost:5173', process.env.ADMIN_ORIGIN || 'http://localhost:5174', process.env.GATEWAY_ORIGIN || 'http://localhost:8080'], credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.use((req: any, res: any, next: () => void) => {
    res.on('finish', () => { const route = req.route?.path || 'unmatched'; httpRequests.inc({ method: req.method, route, status: res.statusCode }); });
    next();
  });
  const adapter = new RedisIoAdapter(app);
  await adapter.connectToRedis();
  app.useWebSocketAdapter(adapter);
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 4100), process.env.HOST || '127.0.0.1');
  process.on('SIGTERM', () => adapter.disconnectRedis());
}
bootstrap().catch(e => { console.error(e); process.exit(1); });
