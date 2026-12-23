# Inventory API

Inventory API for a small shop. This is the project skeleton: it has no business logic and no tables yet.

Stack: TypeScript, NestJS 12, Prisma 7, PostgreSQL 18.

## Setup

You need Node.js 24.15 or newer, pnpm and Docker.

1. Install the packages: `pnpm install`
2. Copy `.env.example` to `.env`.
3. Start PostgreSQL: `docker compose up -d --wait`
4. Start the server: `pnpm start:dev`

`GET http://localhost:3000/health` returns `200` and `{ "status": "ok" }`. It shows only that the server is running; it does not check the database.

PostgreSQL listens on port 5434 and holds two databases: `inventory` for development and `inventory_test` for tests.

## Commands

| Command       | What it does                                |
| ------------- | ------------------------------------------- |
| `pnpm test`   | Runs all tests. PostgreSQL must be running. |
| `pnpm lint`   | Runs oxlint.                                |
| `pnpm format` | Formats the code with Prettier.             |
| `pnpm build`  | Compiles to `dist/`.                        |

## Structure

```
src/
  main.ts          starts the server
  app.module.ts    assembles the modules
  config/          schema that validates environment variables
  database/        database connection
  modules/         one folder per feature
test/              end-to-end tests
prisma/            Prisma schema
```

Feature modules follow these rules:

- Requests go controller → service → repository → Prisma.
- The controller handles HTTP, the service holds business logic, the repository runs queries.
- Only repositories use `PrismaService`. A repository is a plain class in its module's folder, without a separate interface.
- A module that needs the database imports `DatabaseModule`.
- Leave out the layers a module does not need. `health` has only a controller.

The first migration is created together with the first table: `pnpm prisma migrate dev`.

Architecture decisions are in `docs/adr/`.
