#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { generateParkingHtml } from './parking-lot-html.ts';
import { loadScene, validateScene } from './parking-lot.ts';

const input = resolve(process.argv[2] ?? 'assets/parks/example_lot.yaml');
const output = resolve(process.argv[3] ?? input.replace(/\.ya?ml$/i, '.html'));
try {
  const scene = loadScene(input);
  const issues = validateScene(scene);
  if (issues.length > 0) {
    for (const issue of issues) console.error(issue.message);
    process.exitCode = 1;
  } else {
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, generateParkingHtml(scene, basename(input)));
    console.log(output);
  }
} catch (error) {
  console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
