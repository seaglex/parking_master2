#!/usr/bin/env node
import { resolve } from 'node:path';
import { layoutAllSlots, loadScene, validateScene } from './parking-lot.ts';

const path = resolve(process.argv[2] ?? 'assets/parks/example_lot.yaml');
try {
  const scene = loadScene(path);
  const issues = validateScene(scene);
  if (issues.length > 0) {
    for (const issue of issues) console.error(issue.message);
    process.exitCode = 1;
  } else {
    const slots = layoutAllSlots(scene).reduce((sum, band) => sum + band.slots.length, 0);
    console.log(`OK\t${scene.areas.length} areas\t${slots} slots\t${path}`);
  }
} catch (error) {
  console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
