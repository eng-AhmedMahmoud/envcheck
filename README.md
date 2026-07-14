# envcheck

**Validate your `.env` against `.env.example` — and fail loudly _before_ your app runs.**

[![License: GPLv3](https://img.shields.io/badge/License-GPLv3-blue.svg)](./LICENSE)
[![Node >=18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-blue.svg)](#contributing)
[![dependencies: 0](https://img.shields.io/badge/dependencies-0-success.svg)](./package.json)

## The problem

Apps crash at runtime because a required environment variable is missing or malformed — and the failure is silent, late, and confusing. You find out in production, not on your laptop. Every team already keeps a `.env.example` describing which variables the app needs. `envcheck` treats that file as a schema and checks your real `.env` against it, so a missing `DATABASE_URL` or a non-numeric `PORT` fails fast, with a clear message, before a single line of app code runs.

No new config file. No rules written in code. Just the `.env.example` you already maintain.

## Install / Usage

Run it once with no install:

```bash
npx envcheck
```

Or add it to a project as a dev dependency and wire up a script:

```bash
npm i -D envcheck
```

```json
{
  "scripts": {
    "check-env": "envcheck",
    "prestart": "envcheck",
    "predev": "envcheck"
  }
}
```

`prestart` / `predev` make the check automatic — `npm start` won't run until the environment is valid.

**In CI**, fail the pipeline on a bad environment:

```yaml
- run: npx envcheck --strict
```

## Annotations

Annotations live in the **trailing comment** of each line in `.env.example`. Every key is **required** unless marked `optional`. Combine annotations with spaces (e.g. `PORT= # number optional`).

| Annotation     | Meaning                                              | Example                          |
| -------------- | ---------------------------------------------------- | -------------------------------- |
| `optional`     | Key may be absent or empty                           | `SENTRY_DSN= # optional`         |
| `number`       | Value must be a finite number                        | `PORT= # number`                 |
| `boolean`      | Value must be `true`, `false`, `1`, or `0`           | `DEBUG= # boolean`               |
| `url`          | Value must parse as a URL                            | `DATABASE_URL= # url`            |
| `email`        | Value must look like an email address                | `SUPPORT_EMAIL= # email`         |
| `oneof:a\|b\|c` | Value must be one of the listed options              | `NODE_ENV= # oneof:dev\|prod`     |
| `min:N`        | Value must be at least `N` characters long           | `SESSION_SECRET= # min:16`       |

## Example output

Running against the seeded [`examples/`](./examples) folder:

```console
$ envcheck --example examples/.env.example --env examples/.env

Errors (2):
  ✖ PORT — must be a number (got "not-a-number")
  ✖ SESSION_SECRET — must be at least 16 characters (got 9)

Warnings (1):
  ⚠ LEGACY_FEATURE — key not present in .env.example

✖ envcheck failed — 2 error(s), 1 warning(s)
```

A clean environment looks like this:

```console
$ envcheck

✔ envcheck passed
```

## Flags

| Flag                | Description                                             |
| ------------------- | ------------------------------------------------------ |
| `--example <path>`  | Path to the schema file (default: `.env.example`)      |
| `--env <path>`      | Path to the env file (default: `.env`)                 |
| `--strict`          | Treat orphan keys as errors instead of warnings        |
| `--json`            | Emit a machine-readable JSON result                    |
| `--quiet`           | Suppress output; rely on the exit code only            |
| `-h`, `--help`      | Show help                                              |
| `-v`, `--version`   | Show version                                           |

Exit code is `1` when there are any errors, otherwise `0`. Color output respects `NO_COLOR` and is disabled automatically when stdout is not a TTY.

## Programmatic API

```js
import { validate } from 'envcheck';
import { readFileSync } from 'node:fs';

const result = validate({
  example: readFileSync('.env.example', 'utf8'),
  env: readFileSync('.env', 'utf8'),
  strict: false,
});

// => { ok: boolean, errors: [...], warnings: [...] }
if (!result.ok) {
  console.error(result.errors);
  process.exit(1);
}
```

Each error/warning is `{ key, type, message }`, where `type` is one of
`missing`, `empty`, `format`, or `orphan`.

## Why not X?

- **`dotenv`** loads variables — it does not validate them. A missing or garbage value sails straight through into `process.env`.
- **`dotenv-validator` / env-schema libraries** work, but they make you re-declare every variable and its rules **in code**, in a second place that drifts out of sync with your `.env.example`.
- **`envcheck` reuses the `.env.example` you already keep.** The file that documents your env _is_ the schema. Annotations are optional and live where developers already look.

## Contributing

Issues and PRs are welcome. The whole tool is a single ~150-line module (`src/index.js`) plus a thin CLI (`bin/cli.js`) — no build step, no dependencies.

```bash
git clone https://github.com/eng-AhmedMahmoud/envcheck.git
cd envcheck
node --test        # run the test suite
```

Please keep it dependency-free and covered by tests.

## License

GPL-3.0-or-later © 2026 Ahmed Mahmoud (Devya) — see [LICENSE](./LICENSE).

---

Built by [Devya](https://devya.dev) — software that ships. · contact@devya.dev
