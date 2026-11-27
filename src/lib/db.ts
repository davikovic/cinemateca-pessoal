import 'server-only';
import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import { getDatabaseUrl } from './env';

let _sql: NeonQueryFunction<false, false> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  if (!_sql) {
    _sql = neon(getDatabaseUrl());
  }
  return _sql;
}
