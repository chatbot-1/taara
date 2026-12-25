import { buildServer } from './app';
import { loadConfig } from './config';
import { PostgresStore, connectPostgres } from './postgres';

const config = loadConfig();
const { server, close } = buildServer(config, config.databaseUrl ? await PostgresStore.open(connectPostgres(config.databaseUrl)) : undefined);
server.listen(config.port, () => {
  console.log(`Taara server on http://localhost:${config.port}. Guests open ${config.publicWebUrl}`);
  console.log(`Shows are kept in ${config.databaseUrl ? 'Postgres' : config.databasePath}`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { void close().then(() => process.exit(0)); });
