// @ts-check
'use strict';

/**
 * auth.js — Shared Zod contracts + inferred JSDoc types for `/api/auth/*` JSON bodies (F583).
 *
 * Pure module (no Express/DB imports). Per-field 400 codes are kept exactly as before
 * (`auth-error-codes.test.js`); unknown-user vs wrong-password is NOT decided here (route returns
 * `INVALID_CREDENTIALS` for both).
 */

const { z } = require('zod');
const { lenientBodyObject } = require('./common');

/** Validate username: 3-20 chars, alphanumeric + underscore only. */
function isValidUsername(u) {
  return typeof u === 'string' && /^[a-zA-Z0-9_]{3,20}$/.test(u);
}

// Characters a display name may never contain: the five HTML/attribute/JS-string significant ones plus
// C0/C1 control characters. Deny-list, not an allow-list (Vietnamese names must pass; instruction.md §B32).
const DISPLAY_NAME_FORBIDDEN = /[<>&"']|[\u0000-\u001F\u007F-\u009F]/;

/** Validate display name: 2-24 chars (after trim), no HTML-significant or control chars. */
function isValidDisplayName(d) {
  if (typeof d !== 'string') return false;
  const trimmed = d.trim();
  if (trimmed.length < 2 || trimmed.length > 24) return false;
  return !DISPLAY_NAME_FORBIDDEN.test(trimmed);
}

/** Validate password: minimum 6 characters. */
function isValidPassword(p) {
  return typeof p === 'string' && p.length >= 6;
}

/** Per-field 400 responses of POST /register, keyed by schema field (key order = check order). */
const REGISTER_ERRORS = {
  username: {
    error: 'Tên đăng nhập phải từ 3-20 ký tự, chỉ gồm chữ cái, số và dấu gạch dưới.',
    code: 'USERNAME_INVALID',
  },
  displayName: {
    error: 'Tên hiển thị phải từ 2-24 ký tự, không chứa < > & " \' hoặc ký tự điều khiển.',
    code: 'DISPLAY_NAME_INVALID',
  },
  password: {
    error: 'Mật khẩu phải có ít nhất 6 ký tự.',
    code: 'PASSWORD_TOO_SHORT',
  },
};

const LOGIN_ERRORS = {
  '*': { error: 'Vui lòng nhập tên đăng nhập và mật khẩu.', code: 'MISSING_CREDENTIALS' },
};

const UPGRADE_SESSION_ERRORS = {
  '*': { error: 'Thiếu token.', code: 'MISSING_TOKEN' },
};

const registerBodySchema = lenientBodyObject({
  username: z.string().refine(isValidUsername),
  displayName: z.string().refine(isValidDisplayName),
  password: z.string().refine(isValidPassword),
});

// typeof string AND non-empty (#352: a JSON object/array/number must never reach better-sqlite3/bcrypt).
const loginBodySchema = lenientBodyObject({
  username: z.string().min(1),
  password: z.string().min(1),
});

const upgradeSessionBodySchema = lenientBodyObject({
  token: z.string().min(1),
});

const authSessionResponseSchema = z.object({
  user: z.object({
    userId: z.string(),
    displayName: z.string(),
    isGuest: z.boolean(),
    expiresAt: z.number(),
  }),
  displayName: z.string(),
});

/**
 * @typedef {import('zod').infer<typeof registerBodySchema>} RegisterBody
 * @typedef {import('zod').infer<typeof loginBodySchema>} LoginBody
 * @typedef {import('zod').infer<typeof upgradeSessionBodySchema>} UpgradeSessionBody
 * @typedef {import('zod').infer<typeof authSessionResponseSchema>} AuthSessionResponse
 */

module.exports = {
  DISPLAY_NAME_FORBIDDEN,
  isValidUsername,
  isValidDisplayName,
  isValidPassword,
  REGISTER_ERRORS,
  LOGIN_ERRORS,
  UPGRADE_SESSION_ERRORS,
  registerBodySchema,
  loginBodySchema,
  upgradeSessionBodySchema,
  authSessionResponseSchema,
};
