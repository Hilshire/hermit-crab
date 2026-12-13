import { mkdir } from 'fs/promises';
import { dirname, isAbsolute, resolve } from 'path';
import { createSecureContext } from 'tls';
import { DataSourceOptions, DataSource } from 'typeorm';
import {
  Blog, Tag, Comment,
} from './entity';
import { getDatabaseConfig } from './config';
import { BlogSeries1700000000001 } from './migrations/1700000000001-blog-series';
import { InitialSqliteSchema1700000000000 } from './migrations/1700000000000-initial-sqlite-schema';

let appDataSource: Promise<DataSource> | null = null;
export function prepareConnection() {
  if (!appDataSource) {
    appDataSource = (async () => {
      const options = getDataSourceOptions();
      if (options.type === 'sqlite' && options.database !== ':memory:') {
        await mkdir(dirname(options.database), { recursive: true });
      }
      const appDataSource = new DataSource(options);

      return appDataSource.initialize();
    })().catch((error) => {
      // Let the next request retry after a transient connection failure.
      appDataSource = null;
      throw error;
    });
  }

  return appDataSource;
}

function getMysqlSsl() {
  const encoded = process.env.DATABASE_CA_BASE64;
  if (encoded === undefined) return undefined;

  const ca = Buffer.from(encoded.trim(), 'base64').toString('utf8');
  try {
    if (!ca.trim().startsWith('-----BEGIN CERTIFICATE-----')) throw new Error();
    createSecureContext({ ca });
  } catch {
    throw new Error('DATABASE_CA_BASE64 must contain a Base64-encoded PEM certificate');
  }
  return { ca, rejectUnauthorized: true };
}

export function getDataSourceOptions(): DataSourceOptions {
  const config = getDatabaseConfig();
  const common = {
    entities: [Blog, Tag, Comment],
    synchronize: process.env.NODE_ENV !== 'production',
  };

  if (config.type === 'sqlite') {
    const database = config.database === ':memory:' || isAbsolute(config.database)
      ? config.database
      : resolve(process.cwd(), config.database);
    return {
      ...common,
      type: 'sqlite',
      database,
      migrations: [InitialSqliteSchema1700000000000, BlogSeries1700000000001],
      migrationsRun: process.env.NODE_ENV === 'production',
    };
  }

  const {
    host, port, username, password, database,
  } = config;
  const portNum = parseInt(port, 10);
  if (isNaN(portNum)) {
    throw new Error('error port');
  }
  return {
    ...common,
    type: 'mysql',
    host,
    port: portNum,
    ssl: getMysqlSsl(),
    username,
    password,
    database,
    migrations: [BlogSeries1700000000001],
    extra: {
      charset: 'utf8mb4_unicode_ci',
    },
  };
}
