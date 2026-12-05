export interface AppConfig {
  port: number;
  host: string;
  databaseUrl: string;
  partnerApiKey: string;
  gatewayDelayScale: number;
  logLevel: string;
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: numberFromEnv(env.PORT, 3000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:5432/catraca',
    partnerApiKey: env.PARTNER_API_KEY || 'catraca-partner-key',
    gatewayDelayScale: numberFromEnv(env.GATEWAY_DELAY_SCALE, 1),
    logLevel: env.LOG_LEVEL ?? 'info',
  };
}
