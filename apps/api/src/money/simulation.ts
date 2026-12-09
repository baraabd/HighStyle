import { ServiceUnavailableException } from '@nestjs/common';
export function requireSimulationFinance(): void {
  if (process.env.FINANCE_MODE !== 'simulation' || process.env.NODE_ENV === 'production') {
    throw new ServiceUnavailableException('Real-money ledger operations are disabled until a separately reviewed payment adapter is installed.');
  }
}
