# Cinemateca Pessoal

Arquivo cinematográfico pessoal e PWA instalável para organizar filmes que você quer assistir, registrar avaliações e tags de clima, e sortear o próximo filme ("O que assistir hoje?").

Construído com **Next.js (App Router)**, **Tailwind CSS**, **Neon Postgres** (`@neondatabase/serverless`) e proxy exclusivo no servidor para a **API do TMDB**, protegido por PIN pessoal com cookie `httpOnly`.

---

## Pré-requisitos

- **Node.js** 20+ e **npm**
- Uma conta gratuita no **[Neon Postgres](https://neon.tech/)** (ou via Marketplace da Vercel)
- Uma chave da **[API do TMDB](https://www.themoviedb.org/settings/api)** (API Key v3 ou Read Access Token v4)
- Uma conta gratuita na **[Vercel](https://vercel.com/)** para deploy em produção

---

## Configuração Local

### 1. Instalar dependências

```bash
npm install
```

### 2. Provisionar o banco Neon Postgres

1. Crie um projeto gratuito no painel do [Neon](https://console.neon.tech/) (ou conecte o Neon pela integração da Vercel).
2. Copie a **Connection String** (formato `postgresql://...?sslmode=require`).

### 3. Configurar variáveis de ambiente (`.env.local` ou `.env`)

Crie o arquivo `.env.local` (ou `.env`) na raiz do projeto a partir do `.env.example`:

```bash
cp .env.example .env.local
```

No Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Preencha as três variáveis em `.env.local` ou `.env` (ambos já estão no `.gitignore` e nunca devem ser versionados):

```dotenv
DATABASE_URL="postgresql://usuario:senha@ep-seu-endpoint.us-east-2.aws.neon.tech/neondb?sslmode=require"
TMDB_API_KEY="sua_chave_ou_token_tmdb"
APP_PIN="2468"
```

- **`DATABASE_URL`**: URL de conexão SSL do Neon Postgres.
- **`TMDB_API_KEY`**: Chave v3 (ou token v4 começando com `eyJ`) obtida em *Configurações > API* no TMDB. Usada exclusivamente no servidor — nunca exposta ao navegador.
- **`APP_PIN`**: Seu PIN pessoal de acesso ao acervo (validado no servidor para emitir o cookie `httpOnly` `cinemateca_session`).

> **Opcional:** Você pode definir `SESSION_SECRET` se quiser rotacionar a assinatura de sessão de forma independente do `APP_PIN`. Se omitida, a chave de assinatura é derivada com HMAC-SHA256 a partir de `APP_PIN`.

### 4. Executar as migrations no Neon Postgres

Com o `.env.local` (ou `.env`) preenchido, execute a migration inicial (`db/migrations/001_init.sql`) usando:

```bash
npm run db:migrate
```

Esse comando carrega `.env.local` e `.env` via `dotenv-cli` e cria as tabelas `movies`, `tags` e `movie_tags` (além de índices e constraints de integridade) no banco Neon.

### 5. Iniciar em desenvolvimento

```bash
npm run dev
```

Acesse `http://localhost:3000`. Você será redirecionado para `/pin` até informar o `APP_PIN` configurado.

---

## Testes, Build e Qualidade

- **Testes unitários e de integração (Vitest — offline, com mocks de banco e TMDB):**
  ```bash
  npm test
  ```
- **Build de produção (Next.js):**
  ```bash
  npm run build
  ```
- **Testes End-to-End e Rubrica Visual (Playwright — mobile `390×844` e desktop `1440×900`):**
  > Requer `npm run build` executado antes ou servidor rodando conforme `playwright.config.ts`.
  ```bash
  npm run test:e2e
  ```
- **Verificação de tipos e lint:**
  ```bash
  npm run typecheck
  npm run lint
  ```

---

## Deploy Gratuito na Vercel

1. **Publique o repositório** no GitHub, GitLab ou Bitbucket (sem o `.env.local`).
2. **Importe o projeto na Vercel** (*Add New > Project* no painel da Vercel) usando o preset padrão do **Next.js**.
3. **Conecte o Neon Postgres**:
   - Você pode conectar o Neon diretamente via **Vercel Marketplace (`Neon`)** na aba *Storage* do projeto (que injeta `DATABASE_URL` automaticamente), ou colar manualmente a `DATABASE_URL` do seu banco Neon.
4. **Configure as Environment Variables** no painel da Vercel (*Settings > Environment Variables*, marcando *Production* e *Preview* conforme desejado):
   - `DATABASE_URL` — String de conexão do Neon Postgres (`?sslmode=require`)
   - `TMDB_API_KEY` — Sua chave da API do TMDB
   - `APP_PIN` — Seu PIN pessoal de acesso
5. **Aplique a migration no banco de produção** (se ainda não tiver rodado contra o mesmo banco Neon):
   - Localmente apontando `DATABASE_URL` no `.env.local` para o banco de produção (ou executando `vercel env pull .env.local` seguido de `npm run db:migrate`).
6. **Faça o deploy** (*Deploy*). O arquivo `vercel.json` aplica automaticamente os cabeçalhos de segurança (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security`) e `Cache-Control: no-store` para `/api/*`.

---

## Instalação como PWA no Celular

A aplicação expõe `/manifest.webmanifest`, ícones dedicados (`192×192`, `512×512`, `512×512` maskable e `180×180` Apple Touch Icon) e um Service Worker mínimo (`public/sw.js`) em modo **network-only** (sem cache local de catálogo/API para preservar a privacidade por trás do PIN).

- **Android (Chrome):** Abra a URL publicada, toque no menu `⋮` e selecione **"Instalar aplicativo"** / **"Adicionar à tela inicial"**.
- **iOS (Safari):** Abra a URL publicada, toque no botão **Compartilhar** e selecione **"Adicionar à Tela de Início"**.
