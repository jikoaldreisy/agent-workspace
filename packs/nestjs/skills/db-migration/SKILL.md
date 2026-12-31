---

name: db-migration
description: Creates a database migration, checks it for data loss and locking, and applies it only to a target the user has confirmed. Use for adding, changing or removing tables, columns, indexes or constraints. Only the user can start it.
argument-hint: "<schema change>"
user-only: true
kind: implementation
---

# Create and apply a database migration

**Rule for every step:** don't run a command that connects to a database until the user has confirmed the target in step 2. Never assume that the configured database is a local one.

## 1. Find the migration tool

1. Read `package.json` for the ORM and its version, and for existing migration scripts. Use the project's own scripts when it has them.
2. Find the migrations folder. Read the two newest migrations for naming and style.
3. Look up the commands in `references/orm-commands.md`, and check them against the installed version with the tool's `--help`.
4. Check whether the ORM changes the schema on start-up, for example TypeORM's `synchronize: true`. If it does, tell the user, because it bypasses migrations.

## 2. Confirm the target

1. Work out which database the command would use: which variable or config file it reads, and which environment is active.
2. Don't open `.env` files or print a connection string, because they contain passwords. Ask the user for the host and database name if the configuration doesn't show them.
3. Show the user: **environment, host, database name, and the command that would run.**
4. Ask: "Is this the right database, and may I apply the migration to it?" Wait for a clear yes that refers to this target.

If the target is production, or you can't tell, don't apply anything. Prepare the migration and give the user the commands to run through their normal release process.

A yes covers only this target and this migration. Ask again if either changes.

## 3. Write the migration

1. Change the schema or entity file first, if the ORM uses one.
2. Generate the migration **without applying it**. Some generators connect to a database to compare schemas, so do this only after step 2.
3. Read the generated SQL line by line. Generators often turn a rename into a drop and an add, which deletes the data.

Check for:

- **Data loss:** dropped columns or tables, narrower types, renames done as drop and add
- **Existing rows:** a new required column needs a default or a backfill; a new unique constraint fails if duplicates exist
- **Locking:** adding an index, changing a type or validating a constraint can block a large table; use the database's online option where it has one
- **Running code:** the old version of the app must keep working while the new one rolls out. Split breaking changes into add, backfill, switch, then remove in a later release.
- **Undo:** write the reverse migration. If it can't restore the data, say so in a comment.

Never edit a migration that has already been applied anywhere shared. Add a new one.

## 4. Apply it

1. Show the user the final SQL and any risk from the list above.
2. If data could be lost, ask whether a backup exists, and wait for the answer.
3. Apply it to the confirmed target only.
4. Check the migration status. On a disposable local database, also test the undo, then apply it again.
5. If it fails halfway, stop. Report the exact state and don't try repairs without asking.

Never use a reset, force or "accept data loss" option unless the user asks for that option by name.

## 5. Run the project's checks

1. Regenerate the ORM client or types if the project uses them.
2. Run the project's type check, lint and tests, and fix every failure this change caused. Repeat until they pass.

Report the migration file, the target it was applied to (or that it wasn't applied), how to undo it, and what must happen before the production release.
