import fs from 'node:fs/promises';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

function splitSqlStatements(sqlContent: string): string[] {
  const withoutLineComments = sqlContent
    .split(/\r?\n/)
    .map((line) => (line.trimStart().startsWith('--') ? '' : line))
    .join('\n');

  return withoutLineComments
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

async function runMigrations(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('Erro: DATABASE_URL não está configurada. Defina em .env.local ou no ambiente.');
    process.exit(1);
  }

  const migrationsDir = path.resolve(process.cwd(), 'db', 'migrations');
  const entries = await fs.readdir(migrationsDir);
  const migrationFiles = entries.filter((name) => name.endsWith('.sql')).sort();

  if (migrationFiles.length === 0) {
    console.log('Nenhuma migration encontrada em db/migrations.');
    return;
  }

  const sql = neon(databaseUrl);

  for (const filename of migrationFiles) {
    const filePath = path.join(migrationsDir, filename);
    const content = await fs.readFile(filePath, 'utf8');
    const statements = splitSqlStatements(content);

    for (const statement of statements) {
      await sql.query(statement);
    }

    console.log(`Migration aplicada: ${filename} (${statements.length} instruções).`);
  }

  console.log('Migrations concluídas com sucesso.');
}

runMigrations().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Erro desconhecido';
  console.error(`Falha ao aplicar migrations: ${message}`);
  process.exit(1);
});
