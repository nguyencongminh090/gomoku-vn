// @ts-check
'use strict';

/**
 * admin.js — Zod contracts for `/api/admin` (F585). Pure module, non-rejecting: the permission checks and the
 * `ADMIN_*` / `NEWS_*` / cheat codes stay in the services, and `verifyToken` runs before validation.
 */

const { z } = require('zod');
const { lenientBodyObject, passthroughBodySchema, rawField } = require('./common');

/** club actions / cheat resolve / news create + update: the service validates every field. */
const adminObjectBodySchema = passthroughBodySchema;

/** `POST /users/:id/role {role}` */
const adminRoleBodySchema = lenientBodyObject({ role: rawField() });

/** `POST /users/:id/lock {locked, reason}` — only a literal `true` locks. */
const adminLockBodySchema = lenientBodyObject({
  locked: z.unknown().optional().transform((raw) => raw === true),
  reason: rawField(),
});

/**
 * @typedef {z.infer<typeof adminRoleBodySchema>} AdminRoleBody
 * @typedef {z.infer<typeof adminLockBodySchema>} AdminLockBody
 */

module.exports = { adminObjectBodySchema, adminRoleBodySchema, adminLockBodySchema };
