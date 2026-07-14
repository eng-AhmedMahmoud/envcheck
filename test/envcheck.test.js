import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse, validate } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, '..', 'bin', 'cli.js');

// ---------------- parser ----------------

test('parse: basic KEY=value', () => {
  const { map } = parse('FOO=bar');
  assert.equal(map.get('FOO').value, 'bar');
});

test('parse: export prefix, quotes, comments, blanks, inline comment', () => {
  const text = [
    '# a standalone comment',
    '',
    'export EXPORTED=yes',
    'SINGLE=\'hello world\'',
    'DOUBLE="a b c"',
    'INLINE=plain # trailing note',
    'QUOTED_HASH="a#b" # real comment',
    'EMPTY=',
  ].join('\n');
  const { map } = parse(text);
  assert.equal(map.get('EXPORTED').value, 'yes');
  assert.equal(map.get('SINGLE').value, 'hello world');
  assert.equal(map.get('DOUBLE').value, 'a b c');
  assert.equal(map.get('INLINE').value, 'plain');
  assert.equal(map.get('INLINE').comment, 'trailing note');
  assert.equal(map.get('QUOTED_HASH').value, 'a#b');
  assert.equal(map.get('QUOTED_HASH').comment, 'real comment');
  assert.equal(map.get('EMPTY').value, '');
});

// ---------------- required / empty ----------------

test('validate: missing required key is an error', () => {
  const r = validate({ example: 'API_KEY=', env: '' });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].type, 'missing');
  assert.equal(r.errors[0].key, 'API_KEY');
});

test('validate: empty required value is an error', () => {
  const r = validate({ example: 'API_KEY=', env: 'API_KEY=' });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].type, 'empty');
});

test('validate: present required value passes', () => {
  const r = validate({ example: 'API_KEY=', env: 'API_KEY=abc123' });
  assert.equal(r.ok, true);
  assert.equal(r.errors.length, 0);
});

// ---------------- annotations ----------------

test('annotation: optional may be absent or empty', () => {
  assert.equal(validate({ example: 'DEBUG= # optional', env: '' }).ok, true);
  assert.equal(validate({ example: 'DEBUG= # optional', env: 'DEBUG=' }).ok, true);
});

test('annotation: number', () => {
  assert.equal(validate({ example: 'PORT= # number', env: 'PORT=3000' }).ok, true);
  const bad = validate({ example: 'PORT= # number', env: 'PORT=abc' });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].type, 'format');
});

test('annotation: boolean', () => {
  for (const v of ['true', 'false', '1', '0']) {
    assert.equal(validate({ example: 'FLAG= # boolean', env: `FLAG=${v}` }).ok, true);
  }
  assert.equal(validate({ example: 'FLAG= # boolean', env: 'FLAG=yes' }).ok, false);
});

test('annotation: url', () => {
  assert.equal(
    validate({ example: 'BASE= # url', env: 'BASE=https://devya.dev' }).ok,
    true
  );
  assert.equal(validate({ example: 'BASE= # url', env: 'BASE=not a url' }).ok, false);
});

test('annotation: email', () => {
  assert.equal(
    validate({ example: 'MAIL= # email', env: 'MAIL=contact@devya.dev' }).ok,
    true
  );
  assert.equal(validate({ example: 'MAIL= # email', env: 'MAIL=nope' }).ok, false);
});

test('annotation: oneof', () => {
  assert.equal(
    validate({ example: 'ENV= # oneof:dev|prod', env: 'ENV=prod' }).ok,
    true
  );
  assert.equal(
    validate({ example: 'ENV= # oneof:dev|prod', env: 'ENV=staging' }).ok,
    false
  );
});

test('annotation: min', () => {
  assert.equal(
    validate({ example: 'SECRET= # min:8', env: 'SECRET=abcdefgh' }).ok,
    true
  );
  const bad = validate({ example: 'SECRET= # min:8', env: 'SECRET=short' });
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0].message, /at least 8/);
});

test('annotation: multiple space-separated (number optional)', () => {
  // absent + optional => ok
  assert.equal(validate({ example: 'PORT= # number optional', env: '' }).ok, true);
  // present + valid number => ok
  assert.equal(
    validate({ example: 'PORT= # number optional', env: 'PORT=8080' }).ok,
    true
  );
  // present + invalid number => error even though optional
  assert.equal(
    validate({ example: 'PORT= # number optional', env: 'PORT=xx' }).ok,
    false
  );
});

// ---------------- orphans / strict ----------------

test('orphan key is a warning by default', () => {
  const r = validate({ example: 'A=', env: 'A=1\nEXTRA=2' });
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0].type, 'orphan');
  assert.equal(r.warnings[0].key, 'EXTRA');
});

test('orphan key is an error under strict', () => {
  const r = validate({ example: 'A=', env: 'A=1\nEXTRA=2', strict: true });
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].type, 'orphan');
});

// ---------------- CLI integration ----------------

function withTemp(files, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'envcheck-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(dir, name), content);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runCli(args, dir) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1' },
    });
    return { code: 0, stdout };
  } catch (err) {
    return { code: err.status, stdout: err.stdout?.toString() ?? '' };
  }
}

test('CLI: --help exits 0 and prints usage', () => {
  const { code, stdout } = runCli(['--help'], process.cwd());
  assert.equal(code, 0);
  assert.match(stdout, /Usage:/);
  assert.match(stdout, /--strict/);
});

test('CLI: passes on a valid env (exit 0)', () => {
  withTemp(
    { '.env.example': 'API_KEY=\nPORT= # number', '.env': 'API_KEY=x\nPORT=3000' },
    (dir) => {
      const { code, stdout } = runCli([], dir);
      assert.equal(code, 0);
      assert.match(stdout, /passed/);
    }
  );
});

test('CLI: fails on missing key (exit 1)', () => {
  withTemp({ '.env.example': 'API_KEY=', '.env': '' }, (dir) => {
    const { code, stdout } = runCli([], dir);
    assert.equal(code, 1);
    assert.match(stdout, /API_KEY/);
    assert.match(stdout, /failed/);
  });
});

test('CLI: --json emits machine-readable result', () => {
  withTemp({ '.env.example': 'API_KEY=', '.env': '' }, (dir) => {
    const { code, stdout } = runCli(['--json'], dir);
    assert.equal(code, 1);
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.errors[0].key, 'API_KEY');
    assert.ok(Array.isArray(parsed.warnings));
  });
});

test('CLI: --strict turns orphan into failure', () => {
  withTemp(
    { '.env.example': 'A=', '.env': 'A=1\nEXTRA=2' },
    (dir) => {
      assert.equal(runCli([], dir).code, 0);
      assert.equal(runCli(['--strict'], dir).code, 1);
    }
  );
});

test('CLI: custom --example and --env paths', () => {
  withTemp(
    { 'schema.env': 'TOKEN= # min:4', 'prod.env': 'TOKEN=abcd' },
    (dir) => {
      const { code } = runCli(['--example', 'schema.env', '--env', 'prod.env'], dir);
      assert.equal(code, 0);
    }
  );
});
