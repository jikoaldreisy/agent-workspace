---

name: nest-endpoint
description: Adds or changes a NestJS API endpoint, including the DTO, guard, service logic and tests, in the style of the existing modules. Use when asked to "add an endpoint", "create a route", "expose this over the API" or "add CRUD for X".
argument-hint: "<method, path and purpose>"
kind: implementation
---

# Add a NestJS endpoint

## 1. Learn the project's conventions

1. Read `main.ts` and the root module for global prefix, versioning, pipes, guards, interceptors and filters.
2. Open the most similar existing module. Read its controller, service, DTOs and tests from start to finish.
3. Note the ORM, the validation library, how errors are thrown, how the current user is read, and whether routes carry OpenAPI decorators.

If the project uses GraphQL or microservice handlers instead of controllers, follow that pattern for the same steps.

## 2. Settle the contract

Write down:

- Method, path, and success status code
- Request: each field with its type, limits, and whether it is required
- Response: the exact fields, leaving out internal ones
- Who may call it, and for which records
- Error cases with their status codes: invalid input, not logged in, not allowed, not found, conflict

Ask the user if access rules aren't clear from the request or from similar routes. Don't guess who may see the data.

## 3. Build it

1. **DTOs:** a class with validation on every field, including length, range and array size limits. Never accept `id`, owner or role from the caller unless that is the purpose of the route.
2. **Service:** put the logic here. Limit queries to records the user may access, inside the query itself. Load related data in one query, not in a loop. Paginate lists with a maximum page size.
3. **Transaction:** when several writes belong together, use one, and run every query through its client. Send emails, events and HTTP calls after it commits.
4. **Controller:** only routing, guards, DTOs and the call to the service.
5. **Response:** map to a response type. Don't return the entity directly unless the project already hides private fields.
6. **Module:** register new providers, and import the modules they need.
7. **Docs:** add OpenAPI decorators if other routes have them.

If this needs a schema change, stop at that point and tell the user what must change. They can start `db-migration` themselves. Don't create or run migrations from this skill.

## 4. Test it

Follow the existing test style.

- **Service tests:** the normal case and each business rule
- **HTTP tests,** if the project has them: success, invalid input, not logged in, another user's record, not found

Use the project's test database setup. If there is none, don't connect to the database in `.env`; use the mocks the project already uses.

## 5. Run the project's checks

1. Find the type check, lint, test and build commands in `package.json` or the CI configuration.
2. Run them and fix every failure this change caused. Repeat until they pass.
3. If a check already failed before your change, or needs a service that isn't running, say so.

Report the contract, the files changed, who can call the endpoint, and the check results.
