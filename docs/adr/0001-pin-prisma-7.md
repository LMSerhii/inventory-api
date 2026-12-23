# Pin Prisma 7 instead of adopting Prisma 8

We use Prisma ORM 7.10.1, pinned to the exact version, although 8.0.1 is the latest release. Prisma 8 came out on 2026-12-22, one day before this decision, and replaces the client package, the schema format and the migration commands; the documentation we read does not cover a schema without models or testing with NestJS. We verified that 7.10.1 generates a client, runs a query and runs `migrate deploy` against PostgreSQL 18 with an empty schema. The cost is a migration to Prisma 8 later.
