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
 * Build an `onInvalid` mapper from `{ [firstFailingTopLevelKey]: { error, code } }` (key `'*'` = fallback).
 * The first issue wins, so schema key order == the order the route used to check fields.
 *
 * @param {Record<string, { error: string, code: string }>} table
 * @returns {(zodError: import('zod').ZodError) => object}
 */
function fieldErrors(table) {
  return (zodError) => {
    const first = zodError.issues && zodError.issues[0];
    const key = first && Array.isArray(first.path) && first.path.length ? String(first.path[0]) : '*';
    const hit = table[key] || table['*'];
    return hit ? { error: hit.error, code: hit.code } : badPayloadBody(zodError);
  };
}

/**
 * Express middleware validating `req.body` against a Zod schema.
 * Writes the parsed output to `req.validatedBody` and `req.body`.
 *
 * `options.onInvalid` (F583) lets a route keep its own tested 400 codes: it maps the ZodError to the
 * response body; the default stays the generic `BODY_INVALID` shape.
 *
 * @template {import('zod').ZodType} S
 * @param {S} schema
 * @param {{ onInvalid?: (error: import('zod').ZodError) => object }} [options]
 * @returns {import('express').RequestHandler}
 */
function validateBody(schema, options) {
  const onInvalid = (options && options.onInvalid) || badPayloadBody;
  return function validateBodyMiddleware(req, res, next) {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(onInvalid(parsed.error));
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
  fieldErrors,
  validateBody,
  validateQuery,
};
