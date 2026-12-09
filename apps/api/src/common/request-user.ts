import { Role } from '@prisma/client';
import type { Request } from 'express';
export interface AuthUser { id: string; email: string; role: Role; sid: string }
export type AuthedRequest = Request & { user: AuthUser };
