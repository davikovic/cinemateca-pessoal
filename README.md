# Cinemateca Pessoal

Arquivo cinematográfico pessoal e **PWA instalável** para organizar filmes que você quer assistir, registrar avaliações e tags de clima, descobrir **onde assistir no Brasil** com abertura direta no streaming, criar **listas temáticas**, alternar **perfis compartilhados** e gerar **dossiês curatoriais com IA** verificados contra o TMDB.

Construído com **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, **Neon Postgres** (`@neondatabase/serverless`), **Vercel AI SDK + Vercel AI Gateway** e proxy exclusivo no servidor para a **API do TMDB**, protegido por PIN pessoal com cookie `httpOnly`.

![Acervo editorial da Cinemateca Pessoal](docs/media/acervo-desktop.png)

---

## Funcionalidades

### Acervo & Descoberta
- **Cadastro via TMDB ou manual:** busca automática no servidor (`TMDB_API_KEY` nunca exposta ao navegador) trazendo pôster, título, direção, ano e sinopse, com fallback completo para cadastro manual.
- **Organização & avaliação:** status `Quero ver` e `Assistido`, avaliação em 3 níveis (`Não gostei`, `Gostei`, `Amei`) e tags livres de clima/vibe (`Cannes`, `Extremo`, `Sensorial`, `Post-Horror`, etc.) com filtro rápido.
- **"O que assistir hoje?":** sorteio inteligente da lista `Quero ver`, com filtro opcional por tag de clima.

### Onde Assistir (Brasil) & Deep/Universal Links
- **Disponibilidade real no Brasil:** consulta `/movie/{id}/watch/providers` (dados oficiais **TMDB / JustWatch**, região `BR`) dentro da ficha do filme, separando **Assinatura**, **Grátis**, **Aluguel** e **Compra** com deduplicação de planos com anúncios.
- **Botão "Assistir":** abre o **Universal Link** do serviço já buscando o título (acionando o app instalado no celular — Netflix, Prime Video, MUBI, Max, Disney+, Apple TV+, Globoplay, etc.), além de link direto para a página oficial **TMDB / JustWatch**.

### Curadoria Especializada com IA (`/curadoria`)
- **4 curadores padrão prontos + curadores autorais ilimitados:** *Novo Extremismo Europeu*, *Cinema Sensorial & Hipnótico*, *Terror Niilista & Post-Horror* e *Acervo em Diálogo* (todos editáveis, duplicáveis e restauráveis).
- **Rascunhar perfil com IA:** crie um novo curador a partir de uma frase e ajuste manifesto, diretores-farol, o que evitar, nível de obscuridade e tags antes de salvar.
- **Anti-alucinação via TMDB:** todas as indicações geradas via **Vercel AI SDK + Vercel AI Gateway** (com fallback cross-provider) são validadas no servidor contra o TMDB antes de aparecerem no dossiê, excluindo filmes já cadastrados ou dispensados.

### Listas (`/listas`) & Perfis Compartilhados
- **Listas editoriais:** crie mostras e ciclos temáticos, marque listas como **Compartilhada** (visíveis em modo leitura para outros perfis), reordene filmes (`Subir` / `Descer`) e adicione/remova direto da ficha do filme.
- **Perfis na mesma cinemateca:** catálogo e tags são compartilhados entre todos os perfis; status, avaliações, sorteio, listas e dossiês/dispensados são individuais por perfil — exibindo discretamente como os outros perfis avaliaram cada título.

### Segurança & PWA
- **Acesso protegido por PIN:** validação em tempo constante (`timingSafeEqual`) no servidor com cookie `httpOnly` assinado via HMAC-SHA256 e rate limit contra força bruta.
- **Headers endurecidos:** `vercel.json` com `Content-Security-Policy`, `X-Frame-Options: DENY`, `HSTS` e `Cache-Control: no-store` em `/api/*`.
- **PWA instalável:** `manifest.webmanifest`, ícones dedicados e Service Worker `network-only` (sem cache local de catálogo/API).

---

## Galeria & Motions

### Navegação no Acervo, Onde Assistir e Sorteio
![Motion: Acervo, filtro por clima, Onde Assistir e sorteio](docs/media/motion-acervo-drawer.gif)

### Curadoria Especializada, Perfis e Listas
![Motion: Curadoria com IA, troca de perfil e Listas](docs/media/motion-curadoria-perfis.gif)

| Ficha do Filme & Onde Assistir (BR) | Curadoria Especializada (`/curadoria`) |
| :---: | :---: |
| ![Drawer com Onde Assistir e Listas](docs/media/drawer-onde-assistir.png) | ![Página de Curadoria com Dossiê](docs/media/curadoria-dossie.png) |

| Listas Editoriais (`/listas`) | Mobile PWA (`390×844`) |
| :---: | :---: |
| ![Página de Listas](docs/media/listas-editorial.png) | ![Visualização mobile](docs/media/mobile-showcase.png) |

---

## Pré-requisitos

- **Node.js** 22+ e **npm**
- Uma conta gratuita no **[Neon Postgres](https://neon.tech/)** (ou via Marketplace da Vercel)
- Uma chave da **[API do TMDB](https://www.themoviedb.org/settings/api)** (API Key v3 ou Read Access Token v4)
- Uma conta gratuita na **[Vercel](https://vercel.com/)** (para deploy e **Vercel AI Gateway** via OIDC)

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

Crie o arquivo `.env.local` na raiz do projeto a partir do `.env.example` (ou puxe direto da Vercel com `npx vercel env pull .env.local`):

```bash
cp .env.example .env.local
```

No Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Preencha as variáveis em `.env.local` (nunca versionado):

```dotenv
DATABASE_URL="postgresql://usuario:senha@ep-seu-endpoint.us-east-2.aws.neon.tech/neondb?sslmode=require"
TMDB_API_KEY="sua_chave_ou_token_tmdb"
APP_PIN="seu_pin_pessoal"

# Opcional — Vercel AI Gateway (autentica via VERCEL_OIDC_TOKEN ao rodar `vercel env pull`)
AI_CURATOR_MODEL="google/gemini-2.5-flash"
AI_CURATOR_FALLBACK_MODEL="openai/gpt-5.4-mini"
```

- **`DATABASE_URL`**: URL de conexão SSL do Neon Postgres.
- **`TMDB_API_KEY`**: Chave v3 (ou token v4 começando com `eyJ`) usada exclusivamente no servidor.
- **`APP_PIN`**: Seu PIN pessoal de acesso (emitindo o cookie `httpOnly` `cinemateca_session`).
- **`AI_CURATOR_MODEL` / `AI_CURATOR_FALLBACK_MODEL`**: Modelos roteados pelo **Vercel AI Gateway** usando `VERCEL_OIDC_TOKEN` (ou `AI_GATEWAY_API_KEY` fora da Vercel).

> **Opcional:** defina `SESSION_SECRET` se quiser rotacionar a assinatura de sessão de forma independente do `APP_PIN`.

### 4. Executar todas as migrations no Neon Postgres

```bash
npm run db:migrate
```

O script executa em ordem e de forma idempotente:
1. `db/migrations/001_init.sql` (`movies`, `tags`, `movie_tags`)
2. `db/migrations/002_curators.sql` (`curators`, `curator_dossiers`, `curator_dossier_items`, `curator_dismissals` + 4 presets)
3. `db/migrations/003_profiles_lists_watch.sql` (`profiles`, `profile_movies`, `movie_lists`, `movie_list_items` + perfil inicial `Principal`)

### 5. Iniciar em desenvolvimento

```bash
npm run dev
```

Acesse `http://localhost:3000`. Você será redirecionado para `/pin` até informar o `APP_PIN` configurado.

---

## Testes, Build e Qualidade

- **Testes unitários e de integração (Vitest — 9 suítes, 47 testes offline com mocks):**
  ```bash
  npm test
  ```
- **Build de produção (Next.js):**
  ```bash
  npm run build
  ```
- **Testes End-to-End e Rubrica Visual (Playwright — 56 testes em `1440×900` e `390×844`):**
  > Requer `npm run build` executado antes.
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

1. **Publique o repositório** no GitHub, GitLab ou Bitbucket (sem `.env` ou `.env.local`).
2. **Importe o projeto na Vercel** (*Add New > Project*) com o preset padrão do **Next.js**.
3. **Conecte o Neon Postgres** via **Vercel Marketplace (`Neon`)** na aba *Storage* (ou configure `DATABASE_URL`).
4. **Configure as Environment Variables** (*Production*, *Preview* e *Development*):
   - `DATABASE_URL`
   - `TMDB_API_KEY`
   - `APP_PIN`
   - `AI_CURATOR_MODEL` (`google/gemini-2.5-flash`)
   - `AI_CURATOR_FALLBACK_MODEL` (`openai/gpt-5.4-mini`)
5. **Aplique as migrations** no banco de produção (`npx vercel env pull .env.local` seguido de `npm run db:migrate`).
6. **Faça o deploy** (*Deploy*). O `vercel.json` aplica automaticamente os headers de segurança e CSP.

---

## Instalação como PWA no Celular

- **Android (Chrome):** abra a aplicação publicada, toque no menu `⋮` e selecione **"Instalar aplicativo"** / **"Adicionar à tela inicial"**.
- **iOS (Safari):** abra a aplicação publicada, toque em **Compartilhar** e selecione **"Adicionar à Tela de Início"**.
