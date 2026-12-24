# Inventory API

Inventory API for a small shop. Employees log in, manage the list of Products, record Movements and see the Balances.

Stack: TypeScript, NestJS 12, Prisma 7, PostgreSQL 18.

## Setup

You need Node.js 24.15 or newer, pnpm and Docker.

1. Install the packages: `pnpm install`
2. Copy `.env.example` to `.env`.
3. Start PostgreSQL: `docker compose up -d --wait`
4. Apply the migrations: `pnpm prisma migrate deploy`
5. Create the Super Admin: `pnpm super-admin create <email> <name>`
6. Start the server: `pnpm start:dev`

PostgreSQL listens on port 5434 and holds two databases: `inventory` for development and `inventory_test` for tests.

## Commands

| Command                                  | What it does                                                |
| ---------------------------------------- | ----------------------------------------------------------- |
| `pnpm prisma migrate deploy`             | Applies the migrations that the database does not have yet. |
| `pnpm super-admin create <email> <name>` | Creates the Super Admin. Refuses if there already is one.   |
| `pnpm super-admin reset-password`        | Resets the Super Admin's password and ends their sessions.  |
| `pnpm test`                              | Runs all tests. PostgreSQL must be running.                 |
| `pnpm lint`                              | Runs oxlint.                                                |
| `pnpm format`                            | Formats the code with Prettier.                             |
| `pnpm build`                             | Compiles to `dist/`.                                        |

Both `pnpm super-admin` commands print a Temporary Password once; log in with it and change it. Put a name with spaces in quotes. The command compiles the project first. On a server without the development packages, run `node dist/super-admin.js` with the same arguments.

## Endpoints

| Endpoint                     | Access       | What it does                                                                                                                      |
| ---------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                | Public       | Returns `{ "status": "ok" }`. Shows only that the server is running; it does not check the database.                              |
| `POST /auth/login`           | Public       | Takes `{ "email", "password" }` and returns `{ "token" }`. Every failed login returns the same `401`.                             |
| `POST /auth/logout`          | Any Employee | Ends the current session and returns `204`. The Employee's other sessions continue.                                               |
| `POST /auth/logout-all`      | Any Employee | Ends all sessions of the Employee, including the current one, and returns `204`.                                                  |
| `POST /auth/change-password` | Any Employee | Takes `{ "currentPassword", "newPassword" }` and returns `204`. The current session continues; the Employee's other sessions end. |
| `GET /auth/me`               | Any Employee | Returns the Employee's own `id`, `email`, `name` and `role`.                                                                      |

Send the token as `Authorization: Bearer <token>`. A missing, unknown or expired token returns `401`. Invalid input returns `400`.

A session ends 7 days after the last request, and at most 30 days after login even if it is in constant use. The expiry is written to the database at most once an hour, so a session can end up to an hour early. Expired sessions of an Employee are deleted at their next login.

**New endpoints are protected by default.** A global guard returns `401` without a valid token. To open an endpoint to everyone, mark its method with `@Public()`. In a protected endpoint, the `@CurrentSession()` parameter gives the session and its Employee.

To validate input, pass a zod schema to the parameter: `@Body({ schema })`.

### Rate limit

`POST /auth/login` and `POST /auth/change-password` each allow 5 attempts per minute per IP address; more return `429`. Successful and invalid attempts count too. Other endpoints are not limited. To limit one, add `@UseGuards(ThrottlerGuard)` to its method.

- The counters live in the memory of the process: a restart clears them, and several processes do not share them.
- Behind a reverse proxy, the proxy must be configured as trusted. Until then, all clients share the proxy's IP address and therefore one limit. No setting exists for this yet: in `src/main.ts`, set the Express option `trust proxy` to the address of the proxy. Do not set it to `true`, because then a client can choose its own address with the `X-Forwarded-For` header.

### Passwords

- A Temporary Password is valid for 72 hours. After that, login returns the same `401` as for a wrong password.
- Until a Temporary Password is changed, only `POST /auth/change-password` and `POST /auth/logout` accept the token. Every other protected endpoint returns `403`, including new ones. To make an exception, mark the method with `@AllowTemporaryPassword()`.
- An Employee's own password has 12 to 128 characters and does not expire. It must differ from the current one.
- A wrong current password returns `400`, because the token is still valid.

### Managing Employees

| Endpoint                             | Access             | What it does                                                                                                                                                  |
| ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /employees`                     | Super Admin, Admin | Returns all Employees, oldest first: `id`, `email`, `name`, `role` and `disabledAt`, which is `null` unless the Employee is disabled.                         |
| `POST /employees`                    | Super Admin, Admin | Takes `{ "email", "name", "role" }` and returns `201` with the same fields and a `temporaryPassword`, shown only once. An email already in use returns `409`. |
| `POST /employees/:id/reset-password` | Super Admin, Admin | Returns `{ "temporaryPassword" }`, shown only once, and ends all sessions of the Employee.                                                                    |
| `POST /employees/:id/disable`        | Super Admin, Admin | Ends all sessions of the Employee and stops them from logging in. The record is kept. Returns the Employee.                                                   |
| `POST /employees/:id/enable`         | Super Admin, Admin | Lets the Employee log in again with their previous password. Returns the Employee.                                                                            |
| `PATCH /employees/:id/role`          | Super Admin        | Takes `{ "role" }` and returns the Employee. The new Role applies from their next request, without a new login.                                               |

- `role` is `ADMIN`, `MANAGER` or `STAFF`. The Super Admin can create all three; an Admin gets `403` for `ADMIN`.
- `SUPER_ADMIN` returns `400`: the Super Admin is created only from the terminal.
- The Super Admin can reset, disable and enable an Admin, a Manager and Staff; an Admin only a Manager and Staff. Any other target, including themselves, returns `403`.
- No endpoint can reset, disable, enable or change the Role of the Super Admin.
- A Manager and Staff get `403` on all these endpoints.
- An unknown Employee returns `404`; an `:id` that is not a UUID returns `400`.
- A password reset does not enable a Disabled Employee. Disabling an Employee who is already disabled keeps the first `disabledAt`.

To limit endpoints to some Roles, mark the controller class or a single method with `@Roles(['SUPER_ADMIN', 'ADMIN'])`. A mark on a method replaces the one on its class. Without either mark, every Employee can use the endpoint. A limit that depends on another Employee's Role is checked in the service.

### Products

| Endpoint                     | Access                      | What it does                                                                                                                                                                     |
| ---------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /products`              | Any Employee                | Returns all Products that are not archived, ordered by name, then SKU: `id`, `name`, `sku`, `unit`, `balance` and `archivedAt`. `?archived=true` returns only Archived Products. |
| `POST /products`             | Super Admin, Admin, Manager | Takes `{ "name", "sku", "unit" }` and returns `201` with the same fields and a `balance` of 0.                                                                                   |
| `PATCH /products/:id`        | Super Admin, Admin, Manager | Takes any of `name`, `sku` and `unit` and returns the Product.                                                                                                                   |
| `POST /products/:id/archive` | Super Admin, Admin, Manager | Archives a Product that the shop no longer trades in. The record and its Movements are kept. Returns the Product.                                                                |
| `POST /products/:id/restore` | Super Admin, Admin, Manager | Makes an Archived Product usable again. Returns the Product.                                                                                                                     |

- `name` has 1 to 200 characters. Two Products can have the same name.
- `sku` has 1 to 50 characters and is stored in upper case, so `ab-1` and `AB-1` are the same SKU. A SKU already in use returns `409`, also when an Archived Product has it.
- `unit` is `PIECE`, `KILOGRAM`, `LITRE` or `METRE`. After the Product's first Movement, a different Unit returns `409`.
- `balance` is a number with at most 3 decimal places. Only a Movement changes it.
- `archivedAt` is `null` unless the Product is archived. Archiving again keeps the first date.
- Archiving a Product whose Balance is not zero returns `409`.
- An Archived Product can still be changed, by the same rules.
- `archived` is `true` or `false`; any other value returns `400`.
- A `PATCH` with an empty object changes nothing and returns the Product.
- Staff get `403` on all these endpoints except `GET /products`.
- An unknown Product returns `404`; an `:id` that is not a UUID returns `400`.

### Movements

| Endpoint                      | Access                                 | What it does                                                                                                                                                              |
| ----------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /movements`             | Any Employee; Correction not for Staff | Takes `{ "type", "reason", "comment", "lines": [{ "productId", "quantity" }] }`, changes the Balances and returns `201` with the whole Movement.                          |
| `GET /movements/:id`          | Any Employee                           | Returns the whole Movement. An unknown one returns `404`; an `:id` that is not a UUID returns `400`.                                                                      |
| `GET /products/:id/movements` | Any Employee                           | Returns one page of the history of a Product, newest first: `{ "movements", "nextCursor" }`. An unknown Product returns `404`; an `:id` that is not a UUID returns `400`. |

A Movement is returned as `id`, `type`, `reason`, `comment`, `createdAt`, `author` (`id` and `name`) and `lines`. A line has the `product` (`id`, `name`, `sku` and `unit`, as they are now) and the `quantity`. The lines are ordered by the Product's name, then SKU. The server sets the author and the time. No endpoint changes or deletes a Movement: fix a mistake with a Correction.

| `type`    | Effect on the Balance | `reason`                             |
| --------- | --------------------- | ------------------------------------ |
| `RECEIPT` | Raises it             | `DELIVERY`, `RETURN` or `CORRECTION` |
| `ISSUE`   | Lowers it             | `SALE`, `WRITE_OFF` or `CORRECTION`  |

- Any other combination of `type` and `reason` returns `400`.
- `comment` has up to 500 characters. It is required for a `CORRECTION` and optional otherwise; without one, or with `null` or blank text, the Movement has `null`.
- A Movement has 1 to 100 lines, each with a different Product.
- `quantity` is a number greater than 0, at most 1,000,000, with at most 3 decimal places. A Product whose `unit` is `PIECE` takes only whole numbers.
- Staff get `403` for a `CORRECTION`.
- An unknown Product returns `404`.
- An Archived Product returns `409`: restore it first.
- An Issue that exceeds a Balance returns `409`; its `productIds` lists all Products that are short.
- A Movement that is refused changes no Balance and is not recorded.

In the history of a Product, a record has the same fields as a Movement, but the `quantity` of this Product instead of `lines`. All query parameters are optional:

- `type` and `reason` show only the Movements with these values. An unknown value returns `400`; a `type` and a `reason` that do not go together give an empty page.
- `cursor` gives the next page. A page has 50 records: send the `nextCursor` of the previous page with the same filters. On the last page, `nextCursor` is `null`. A cursor that is not from the history of this Product returns `400`; an unknown Product returns `404` with any UUID as the cursor.

## Tests

Tests use the `inventory_test` database: they apply the migrations to it and delete all its data. To use another server, set `TEST_DATABASE_URL`; the database must still be called `inventory_test`.

The test files run one after another. An end-to-end test that stores data starts with `createTestApp()` from `test/test-app.ts`, which empties the database. `createSuperAdmin()` gives a Super Admin whose password is already their own. `hireEmployee()` does the same for another Role and logs the Employee in. `hireTeam()` gives a Super Admin, a Manager and Staff at once, and `addProduct()` creates a Product. For any other Employee with a Temporary Password, call `makePasswordOwn()`; otherwise most endpoints return `403`. `createTestApp()` turns the rate limit off; to test it, pass `{ rateLimit: true }` as the second argument.

## Structure

```
src/
  main.ts          starts the server
  super-admin.ts   terminal command for the Super Admin
  app.module.ts    assembles the modules
  config/          schema that validates environment variables
  database/        database connection
  modules/         one folder per feature
test/              end-to-end tests
prisma/            Prisma schema and migrations
```

Feature modules follow these rules:

- Requests go controller → service → repository → Prisma.
- The controller handles HTTP, the service holds business logic, the repository runs queries.
- Only repositories use `PrismaService`. A repository is a plain class in its module's folder, without a separate interface.
- A module that needs the database imports `DatabaseModule`.
- Leave out the layers a module does not need. `health` has only a controller.

After a change in `prisma/schema.prisma`, create a migration: `pnpm prisma migrate dev --name <name>`.

Architecture decisions are in `docs/adr/`.
