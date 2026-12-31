# Migration commands by ORM

Prefer the scripts in the project's `package.json`. Run the tools through the project's package manager, and confirm options with `--help`, because they change between versions.

"Connects" means the command contacts a database, so the target must be confirmed first.

| Tool      | Create without applying                                                                              | Show status                                             | Apply                                                           | Undo the last one                                     |
| --------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------- |
| Prisma    | `prisma migrate dev --create-only --name <name>` (connects)                                          | `prisma migrate status` (connects)                      | local: `prisma migrate dev`; elsewhere: `prisma migrate deploy` | no built-in command; write a new migration            |
| TypeORM   | `typeorm migration:generate <path> -d <data-source>` (connects) or `typeorm migration:create <path>` | `typeorm migration:show -d <data-source>` (connects)    | `typeorm migration:run -d <data-source>`                        | `typeorm migration:revert -d <data-source>`           |
| Drizzle   | `drizzle-kit generate`                                                                               | compare the migrations folder with the migrations table | `drizzle-kit migrate`                                           | no built-in command; write a new migration            |
| MikroORM  | `mikro-orm migration:create` (may connect)                                                           | `mikro-orm migration:pending` (connects)                | `mikro-orm migration:up`                                        | `mikro-orm migration:down`                            |
| Sequelize | `sequelize-cli migration:generate --name <name>`                                                     | `sequelize-cli db:migrate:status` (connects)            | `sequelize-cli db:migrate`                                      | `sequelize-cli db:migrate:undo`                       |
| Knex      | `knex migrate:make <name>`                                                                           | `knex migrate:status` (connects)                        | `knex migrate:latest`                                           | `knex migrate:rollback` (undoes the whole last batch) |

## Dangerous commands

These can delete data or skip review. Don't run them unless the user asks for them by name and has confirmed the target.

- `prisma migrate reset`, `prisma db push --accept-data-loss`
- `prisma migrate dev` anywhere except a development database; it may offer to reset it
- `typeorm schema:sync`, `typeorm schema:drop`
- `drizzle-kit push`, which applies the schema without a migration file
- `mikro-orm schema:update --run`, `mikro-orm migration:fresh`
- `sequelize-cli db:drop`, `sequelize-cli db:migrate:undo:all`
- `knex migrate:rollback --all`

## Notes

- **Prisma** can't mark a rename. Edit the generated SQL to use `RENAME COLUMN`.
- **TypeORM** wraps migrations in a transaction by default. PostgreSQL's `CREATE INDEX CONCURRENTLY` can't run in one, so that migration must turn the transaction off.
- **MySQL** commits each schema statement on its own, so a failed migration can leave half its changes in place.
