# Runa Rancher — Deploy no Vercel

Guia de implantação do Runa Rancher no Vercel com PostgreSQL (Neon).

## Pré-requisitos

- Conta no [Vercel](https://vercel.com) (gratuita)
- Conta no [Neon](https://neon.tech) (gratuita) — banco PostgreSQL serverless
- Repo no GitHub com este projeto

## Variáveis de ambiente

Configure no Vercel → Settings → Environment Variables (para Production, Preview e Development):

| Variável | Descrição | Exemplo |
|----------|-----------|---------|
| `DATABASE_URL` | Connection string do Neon | `postgresql://user:pass@host/db?sslmode=require` |
| `JWT_SECRET` | Segredo para JWT (64 hex) | `openssl rand -hex 32` |

> **Importante**: NÃO inclua `&channel_binding=require` na URL — o Prisma não aceita esse parâmetro. Use apenas `?sslmode=require`.

## Passo a passo

### 1. Preparar o banco Neon
1. Crie um projeto em https://neon.tech
2. Copie a connection string (formato `postgresql://...?sslmode=require`)
3. As tabelas são criadas automaticamente no primeiro deploy (via `postinstall: prisma generate` + runtime Prisma)
   - Ou rode manualmente: `bun run db:push` com a `DATABASE_URL` apontando para o Neon

### 2. Subir o código no GitHub
```bash
git add -A
git commit -m "Vercel-ready: PostgreSQL (Neon), env vars, postinstall prisma generate"
git push origin main
```

### 3. Importar no Vercel
1. Acesse https://vercel.com/new
2. Importe o repo do GitHub
3. **Framework Preset**: Next.js (detectado automaticamente)
4. **Build Command**: `bun run build` (já configurado em `vercel.json`)
5. **Install Command**: `bun install` (já configurado)
6. Adicione as variáveis de ambiente (`DATABASE_URL` e `JWT_SECRET`)
7. Clique em **Deploy**

### 4. Configurar o banco (após primeiro deploy)
Se as tabelas ainda não existirem, rode localmente:
```bash
# No .env local, aponte DATABASE_URL para o Neon
bun run db:push
```

## Arquitetura

- **Frontend**: Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui
- **Backend**: API Routes do Next.js (runtime `nodejs`)
- **Banco**: PostgreSQL no Neon (serverless)
- **ORM**: Prisma 6
- **Auth**: scrypt (Node nativo) + JWT (jsonwebtoken)
- **Sessão**: token JWT no `localStorage` do cliente + header `Authorization: Bearer`
  - (Evita problemas de SameSite/cookie em iframes/preview)
- **Saves de jogo**: `localStorage` no cliente (slots 99 local, 98 cache online)
- **Saves online**: tabela `RancherSave` no PostgreSQL (1 por usuário)

## Desenvolvimento local

```bash
bun install
cp .env.example .env  # preencha com seus valores
bun run db:push
bun run dev
```

## Scripts

| Script | Descrição |
|--------|-----------|
| `bun run dev` | Servidor de desenvolvimento (porta 3000) |
| `bun run build` | Build de produção |
| `bun run start` | Servidor de produção |
| `bun run lint` | ESLint |
| `bun run db:push` | Sincroniza schema do Prisma com o banco |
| `bun run db:generate` | Gera o Prisma Client |

## Notas

- **SQLite não funciona no Vercel** — o filesystem é efêmero em serverless. Por isso usamos PostgreSQL no Neon.
- O `postinstall: prisma generate` roda automaticamente no build do Vercel, garantindo que o Prisma Client esteja disponível.
- O `JWT_SECRET` é obrigatório em produção — sem ele, os tokens não são válidos.
