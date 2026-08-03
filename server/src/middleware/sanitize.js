import { filterXSS } from 'xss';

// Recursively strip XSS payloads from all string values in req.body.
function clean(value) {
  if (typeof value === 'string') return filterXSS(value);
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) value[k] = clean(value[k]);
    return value;
  }
  return value;
}

export function xssClean(req, _res, next) {
  if (req.body && typeof req.body === 'object') req.body = clean(req.body);
  next();
}
