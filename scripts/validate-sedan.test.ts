import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parse, stringify } from 'yaml';
import { validateSedan } from './validate-sedan.ts';

const gltfPath = fileURLToPath(new URL('../assets/sedan1/sedan_wheels.gltf', import.meta.url));
const yamlPath = fileURLToPath(new URL('../assets/sedan1/vehicle_sedan.yaml', import.meta.url));

interface TestConfig {
  width: number;
  height: number;
  ground_clearance: number;
  body_outline: number[][];
  tire: { rolling_radius: number };
  mirror: { x: number; y: number; size: number[] };
  [key: string]: unknown;
}

function baseConfig(): TestConfig {
  return parse(readFileSync(yamlPath, 'utf8')) as TestConfig;
}

// Test-only envelopes deliberately differ from the production config. They
// prove the validator can pass a containing envelope without changing assets.
function containingConfig(): TestConfig {
  return {
    ...baseConfig(),
    width: 1.92,
    ground_clearance: 0,
    body_outline: [
      [-1.062, -0.96],
      [3.568, -0.96],
      [3.568, 0.96],
      [-1.062, 0.96],
    ],
    mirror: { x: 2.02, y: 0.98, size: [0.21, 0.26] },
  };
}

function runWithConfig(t: test.TestContext, config: TestConfig, tolerance = 0.005) {
  const directory = mkdtempSync(join(tmpdir(), 'sedan-validation-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'vehicle.yaml');
  writeFileSync(path, stringify(config));
  return validateSedan(gltfPath, path, tolerance);
}

test('accepts render geometry contained by configured collision envelopes', (t) => {
  const report = runWithConfig(t, containingConfig());
  assert.equal(report.failureCount, 0, report.checks.filter((check) => check.level === 'fail').map((check) => `${check.label}: ${check.detail}`).join('\n'));
  assert.ok(report.checks.some((check) => check.label === 'body' && check.level === 'pass'));
  assert.match(report.checks[0].detail, /^type\ttotal\tout\tmax\(mm\)/);
});

test('reports directional body projection overflows', (t) => {
  const config = containingConfig();
  config.body_outline = [
    [-1.062, -0.85],
    [3.568, -0.85],
    [3.568, 0.85],
    [-1.062, 0.85],
  ];
  const report = runWithConfig(t, config);
  assert.ok(report.checks.some((check) => check.label === 'body' && check.level === 'fail'));
  assert.match(report.checks[0].detail, /outline_y\+\t\d+\t[1-9]\d*\t/);
  assert.match(report.checks[0].detail, /outline_y-\t\d+\t[1-9]\d*\t/);
});

test('reports mirror-specific directional overflows', (t) => {
  const config = containingConfig();
  config.mirror = { ...config.mirror, size: [0.10, 0.26] };
  const report = runWithConfig(t, config);
  assert.match(report.checks[0].detail, /left-mirror-x\+\t\d+\t[1-9]\d*\t/);
  assert.match(report.checks[0].detail, /right-mirror-x\+\t\d+\t[1-9]\d*\t/);
});

test('checks maximum body height and ignores low points', (t) => {
  const config = containingConfig();
  config.ground_clearance = 0.16;
  config.height = 1.44;
  const report = runWithConfig(t, config);
  assert.ok(report.checks.some((check) => check.label === 'body' && check.level === 'fail'));
  assert.match(report.checks[0].detail, /top\t\d+\t[1-9]\d*\t/);
  assert.match(report.checks[0].detail, /bottom\t\d+\t[1-9]\d*\t\d+\.\d{3}/);
});

test('rejects a concave body collision outline', (t) => {
  const config = containingConfig();
  config.body_outline = [
    [-1.062, -0.96],
    [3.568, -0.96],
    [3.568, 0.96],
    [1.0, 0.2],
    [-1.062, 0.96],
  ];
  const report = runWithConfig(t, config);
  assert.ok(report.checks.some((check) => check.label === 'body_outline convexity' && check.level === 'fail'));
});
