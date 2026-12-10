import { loadConfig } from './config/env.js';
import { buildApp } from './app.js';
import { sweepStaleTempDirectories } from './services/tempDirectorySweeper.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await buildApp({ config });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down SaveVideo API');
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  const swept = await sweepStaleTempDirectories();
  if (swept.removed > 0) {
    app.log.info(swept, 'removed stale temporary media directories');
  }

  try {
    await app.listen({ port: config.PORT, host: config.HOST });
  } catch (error) {
    app.log.error({ err: error }, 'failed to start server');
    process.exit(1);
  }
}

void main();
