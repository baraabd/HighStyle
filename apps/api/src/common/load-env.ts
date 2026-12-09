// Load the monorepo's .env in local development regardless of pnpm workspace cwd.
// Real environment variables (CI/Compose/Kubernetes) always take precedence.
import { config } from 'dotenv';
import { resolve } from 'node:path';
config({ path: resolve(__dirname, '../../../../.env.maison.local'), override: false, quiet: true });
