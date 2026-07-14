/**
 * envcheck — validate a project's .env against its .env.example schema.
 *
 * Zero runtime dependencies. Node built-ins only.
 *
 * The schema is the set of keys in .env.example. Each key is REQUIRED unless
 * annotated `optional`. Annotations live in the trailing comment of the
 * .env.example line, e.g. `PORT= # number optional`.
 *
 * Supported annotations:
 *   optional        key may be absent or empty
 *   number          value must be a finite number
 *   boolean         value must be one of true|false|1|0
 *   url             value must parse as a URL
 *   email           value must look like an email address
 *   oneof:a|b|c     value must be one of the listed options
 *   min:N           value must be at least N characters long
 */

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const BOOLEANS = new Set(['true', 'false', '1', '0']);

/**
 * Parse dotenv-style text into an ordered array of entries and a lookup map.
 * Each entry: { key, value, comment, raw }.
 * `comment` is the trailing (or standalone) comment text without the leading `#`.
 */
export function parse(text) {
  const entries = [];
  const map = new Map();
  const lines = String(text ?? '').split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;

    // Strip optional `export ` prefix.
    const body = line.replace(/^export\s+/, '');

    const eq = body.indexOf('=');
    if (eq === -1) continue; // not a KEY=value line

    const key = body.slice(0, eq).trim();
    if (!key) continue;

    let rest = body.slice(eq + 1);

    // Handle quoted values, preserving inner content and detecting trailing comments.
    let value;
    let comment = '';
    const first = rest.trimStart()[0];
    if (first === '"' || first === "'") {
      const lead = rest.length - rest.trimStart().length;
      const quote = first;
      const start = lead + 1;
      const end = rest.indexOf(quote, start);
      if (end !== -1) {
        value = rest.slice(start, end);
        const after = rest.slice(end + 1);
        const hash = after.indexOf('#');
        if (hash !== -1) comment = after.slice(hash + 1).trim();
      } else {
        // Unterminated quote — treat remainder as the value.
        value = rest.slice(start);
      }
    } else {
      // Unquoted: an inline comment starts at the first ` #`.
      const hash = rest.indexOf('#');
      if (hash !== -1) {
        comment = rest.slice(hash + 1).trim();
        rest = rest.slice(0, hash);
      }
      value = rest.trim();
    }

    const entry = { key, value, comment, raw };
    entries.push(entry);
    map.set(key, entry);
  }

  return { entries, map };
}

/** Turn a trailing comment into a list of annotation tokens. */
function annotationsOf(comment) {
  if (!comment) return [];
  return comment.split(/\s+/).filter(Boolean);
}

/** Validate a single value against one annotation token. Returns error msg or null. */
function checkAnnotation(token, value) {
  const [name, arg] = token.split(/:(.*)/s);
  switch (name) {
    case 'number':
      return Number.isFinite(Number(value)) && value.trim() !== ''
        ? null
        : `must be a number (got "${value}")`;
    case 'boolean':
      return BOOLEANS.has(value)
        ? null
        : `must be a boolean [true|false|1|0] (got "${value}")`;
    case 'url':
      try {
        // eslint-disable-next-line no-new
        new URL(value);
        return null;
      } catch {
        return `must be a valid URL (got "${value}")`;
      }
    case 'email':
      return EMAIL_RE.test(value) ? null : `must be a valid email (got "${value}")`;
    case 'oneof': {
      const opts = (arg ?? '').split('|').filter(Boolean);
      return opts.includes(value)
        ? null
        : `must be one of [${opts.join('|')}] (got "${value}")`;
    }
    case 'min': {
      const n = Number(arg);
      return value.length >= n
        ? null
        : `must be at least ${n} characters (got ${value.length})`;
    }
    default:
      return null; // unknown annotation — ignore, forward-compatible
  }
}

/**
 * Validate an env against an example schema.
 * @param {{ example: string, env: string, strict?: boolean }} input
 * @returns {{ ok: boolean, errors: Array, warnings: Array }}
 */
export function validate({ example, env, strict = false }) {
  const schema = parse(example);
  const actual = parse(env);
  const errors = [];
  const warnings = [];

  for (const spec of schema.entries) {
    const tokens = annotationsOf(spec.comment);
    const optional = tokens.includes('optional');
    const has = actual.map.has(spec.key);
    const value = has ? actual.map.get(spec.key).value : '';

    if (!has || value === '') {
      if (!optional) {
        errors.push({
          key: spec.key,
          type: has ? 'empty' : 'missing',
          message: has ? 'required value is empty' : 'required key is missing',
        });
      }
      continue; // nothing to type-check on an absent/empty value
    }

    for (const token of tokens) {
      if (token === 'optional') continue;
      const msg = checkAnnotation(token, value);
      if (msg) errors.push({ key: spec.key, type: 'format', message: msg });
    }
  }

  // Orphan keys: present in .env but absent from the schema.
  for (const entry of actual.entries) {
    if (!schema.map.has(entry.key)) {
      const item = {
        key: entry.key,
        type: 'orphan',
        message: 'key not present in .env.example',
      };
      if (strict) errors.push(item);
      else warnings.push(item);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export default validate;
