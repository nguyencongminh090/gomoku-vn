// @ts-check
'use strict';

/**
 * http.js — Express boundary validation helpers (F579).
 *
 * On failure, responds HTTP 400 with a stable error shape:
 *   { error: 'Dữ liệu gửi lên không hợp lệ.', code: 'BODY_INVALID', issues: [{ path, message }] }
 * `code: 'BODY_INVALID'` matches server/middleware/errorHandler.js and i18n key `err.body_invalid`.
 */

const BAD_PAYLOAD_CODE = 'BODY_INVALID';
const BAD_PAYLOAD_MESSAGE = 'Dữ liệu gửi lên không hợp lệ.';

/**
 * @typedef {{ path: string, message: string }} ValidationIssue
 * @typedef {{ error: string, code: 'BODY_INVALID', issues: ValidationIssue[] }} ValidationErrorBody
 * @typedef {import('express').Request & { validatedBody?: any, validatedQuery?: any, user?: { userId?: string | null, isGuest?: boolean } }} ValidatedRequest
 */

/**
 * Flatten a ZodError into a stable, client-safe issue list (no raw inputs or stack traces).
 *
 * @param {import('zod').ZodError} zodError
 * @returns {ValidationIssue[]}
 */
function formatZodIssues(zodError) {
  const rawIssues = Array.isArray(zodError && zodError.issues) ? zodError.issues : [];
  return rawIssues.map((issue) => ({
    path: Array.isArray(issue.path) ? issue.path.map(String).join('.') : '',
    message: typeof issue.message === 'string' ? issue.message : 'Invalid value',
  }));
}

/**
 * Build the stable 400 error body for a Zod failure.
 *
 * @param {import('zod').ZodError} zodError
 * @returns {ValidationErrorBody}
 */
function badPayloadBody(zodError) {
  return {
    error: BAD_PAYLOAD_MESSAGE,
    code: BAD_PAYLOAD_CODE,
    issues: formatZodIssues(zodError),
  };
}

/**
 * Express middleware validating `req.body` against a Zod schema.
 * Writes the parsed output to `req.validatedBody` and `req.body`.
 *
 * @template {import('zod').ZodType} S
 * @param {S} schema
 * @returns {import('express').RequestHandler}
 */
function validateBody(schema) {
  return function validateBodyMiddleware(req, res, next) {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(badPayloadBody(parsed.error));
    }
    /** @type {ValidatedRequest} */ (req).validatedBody = parsed.data;
    req.body = parsed.data;
    return next();
  };
}

/**
 * Express middleware validating `req.query` against a Zod schema.
 * Writes the parsed output to `req.validatedQuery` (leaving Express's raw `req.query` intact).
 *
 * @template {import('zod').ZodType} S
 * @param {S} schema
 * @returns {import('express').RequestHandler}
 */
function validateQuery(schema) {
  return function validateQueryMiddleware(req, res, next) {
    const parsed = schema.safeParse(req.query ?? {});
    if (!parsed.success) {
      return res.status(400).json(badPayloadBody(parsed.error));
    }
    /** @type {ValidatedRequest} */ (req).validatedQuery = parsed.data;
    return next();
  };
}

module.exports = {
  BAD_PAYLOAD_CODE,
  BAD_PAYLOAD_MESSAGE,
  formatZodIssues,
  badPayloadBody,
  validateBody,
  validateQuery,
};
