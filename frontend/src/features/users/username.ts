// A username is lowercase letters, digits and `_` (#87, widened by a-username-may-hold-an-underscore,
// docs/business/user/context_decision.md) — so accounts moved from warehouse_infra keep their login. The server's
// gate is the same pattern on CreateUser and UpdateUser (user.proto); every dialog that types a username checks it
// with this before anything is sent. No shape rule beyond the characters: a `_` may lead, trail or repeat.
const USERNAME_PATTERN = /^[a-z0-9_]+$/;

export function isUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value);
}
