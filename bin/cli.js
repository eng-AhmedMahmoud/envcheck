#!/usr/bin/env node
/**
 * envcheck CLI — validate .env against .env.example before your app runs.
 * Zero dependencies. Node built-ins only.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validate } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---------- color ----------
const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const red = paint('31');
const yellow = paint('33');
const green = paint('32');
const dim = paint('2');
const bold = paint('1');

// ---------- version ----------
function pkgVersion() {
  try {
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
    return pkg.version;
  } catch {
    return '0.0.0';
  }
}

// ---------- help ----------
const HELP = `envcheck — validate your .env against .env.example before your app runs

Usage:
  envcheck [options]

Options:
  --example <path>   Path to schema file       (default: .env.example)
  --env <path>       Path to env file          (default: .env)
  --strict           Treat orphan keys as errors, not warnings
  --json             Output machine-readable JSON result
  --quiet            Suppress output; rely on exit code only
  -h, --help         Show this help
  -v, --version      Show version

Exit codes:
  0  all checks passed
  1  one or more errors

Annotations (in the trailing comment of each .env.example line):
  # optional        key may be absent or empty
  # number          value must be a finite number
  # boolean         value must be true|false|1|0
  # url             value must parse as a URL
  # email           value must look like an email
  # oneof:a|b|c     value must be one of the options
  # min:N           value must be at least N characters
  (combine them: PORT= # number optional)

Examples:
  npx envcheck
  envcheck --strict
  envcheck --example .env.example --env .env.production
  envcheck --json

Built by Devya — https://devya.dev · contact@devya.dev`;

// ---------- arg parsing ----------
function parseArgs(argv) {
  const opts = {
    example: '.env.example',
    env: '.env',
    strict: false,
    json: false,
    quiet: false,
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--example': opts.example = argv[++i]; break;
      case '--env': opts.env = argv[++i]; break;
      case '--strict': opts.strict = true; break;
      case '--json': opts.json = true; break;
      case '--quiet': opts.quiet = true; break;
      case '-h':
      case '--help': opts.help = true; break;
      case '-v':
      case '--version': opts.version = true; break;
      default:
        if (a && a.startsWith('-')) {
          process.stderr.write(`envcheck: unknown option "${a}"\n`);
          process.exit(2);
        }
    }
  }
  return opts;
}

function readOrExit(path, label) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    process.stderr.write(`envcheck: cannot read ${label} file "${path}"\n`);
    process.exit(2);
  }
}

// ---------- main ----------
function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    process.stdout.write(HELP + '\n');
    process.exit(0);
  }
  if (opts.version) {
    process.stdout.write(pkgVersion() + '\n');
    process.exit(0);
  }

  const example = readOrExit(opts.example, 'example');
  const env = readOrExit(opts.env, 'env');

  const result = validate({ example, env, strict: opts.strict });

  if (opts.json) {
    if (!opts.quiet) process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exit(result.ok ? 0 : 1);
  }

  if (!opts.quiet) {
    const out = [];
    if (result.errors.length) {
      out.push(bold(red(`Errors (${result.errors.length}):`)));
      for (const e of result.errors) {
        out.push(`  ${red('✖')} ${bold(e.key)} — ${e.message}`);
      }
    }
    if (result.warnings.length) {
      if (out.length) out.push('');
      out.push(bold(yellow(`Warnings (${result.warnings.length}):`)));
      for (const w of result.warnings) {
        out.push(`  ${yellow('⚠')} ${bold(w.key)} — ${w.message}`);
      }
    }

    if (out.length) out.push('');
    if (result.ok) {
      const note = result.warnings.length ? ` ${dim(`(${result.warnings.length} warning(s))`)}` : '';
      out.push(green('✔ envcheck passed') + note);
    } else {
      out.push(
        red(`✖ envcheck failed`) +
          ` ${dim(`— ${result.errors.length} error(s), ${result.warnings.length} warning(s)`)}`
      );
    }
    process.stdout.write(out.join('\n') + '\n');
  }

  process.exit(result.ok ? 0 : 1);
}

main();
