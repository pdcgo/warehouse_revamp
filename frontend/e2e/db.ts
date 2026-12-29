import { DB_NAME } from "./env";

// The automated-test database is SEPARATE from the development database the owner reviews on:
// same Postgres (:5433), different database. Tests must never read or write `postgres`.
//
// ADMIN_DSN points at the maintenance database ("postgres") — used only to drop/create the test
// database. TEST_DSN is what the migrations, the seed, and the e2e backend actually use: warehouse_test,
// or this worker's own database when `san test full --workers N` runs several at once (e2e/env.ts).
// Both carry TimeZone=Asia/Jakarta: the server's sessions take their calendar from the DSN alone, so without
// it CURRENT_DATE and every timestamptz → date cast would be the UTC day
// (docs/technical/architecture/context_decision.md#the-system-runs-on-jakarta-time).
export const ADMIN_DSN =
  "host=localhost port=5433 user=user password=password dbname=postgres sslmode=disable TimeZone=Asia/Jakarta";
export const TEST_DSN = `host=localhost port=5433 user=user password=password dbname=${DB_NAME} sslmode=disable TimeZone=Asia/Jakarta`;
