import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { generateParkingHtml } from './parking-lot-html.ts';
import { layoutAllSlots, loadScene, validateScene } from './parking-lot.ts';
import type { SceneConfig } from './parking-lot.ts';

const examplePath = fileURLToPath(new URL('../assets/parks/example_lot.yaml', import.meta.url));

test('example lot has no overlaps and generates five slots', () => {
  const scene = loadScene(examplePath);
  assert.deepEqual(validateScene(scene), []);
  assert.deepEqual(layoutAllSlots(scene).map((band) => band.slots.length), [3, 2]);
  assert.deepEqual(layoutAllSlots(scene)[1].slots.map((slot) => slot.center[1]), [2.85, 8.55]);
});

test('touching area edges are allowed', () => {
  const scene: SceneConfig = {
    vehicle_asset: 'assets/sedan1',
    slot_sizes: { slot_perpendicular: [5.3, 2.6], slot_parallel: [5.7, 2.4] },
    player_start: [0, 0, 0],
    areas: [
      { name: 'a', kind: 'wall', box: [0, 0, 2, 2] },
      { name: 'b', kind: 'curb', box: [2, 0, 3, 2] },
    ],
  };
  assert.deepEqual(validateScene(scene), []);
});

test('positive-area area intersections are reported by name', () => {
  const scene: SceneConfig = {
    vehicle_asset: 'assets/sedan1',
    slot_sizes: { slot_perpendicular: [5.3, 2.6], slot_parallel: [5.7, 2.4] },
    player_start: [0, 0, 0],
    areas: [
      { name: 'wall_a', kind: 'wall', box: [0, 0, 2, 2] },
      { name: 'curb_b', kind: 'curb', box: [1, 1, 3, 2] },
    ],
  };
  const issues = validateScene(scene);
  assert.equal(issues.length, 1);
  assert.match(issues[0].message, /OVERLAP wall_a <> curb_b: 1\.000000 m²/);
});

test('slot bands must contain an integer number of slots', () => {
  const scene = loadScene(examplePath);
  scene.areas.find((area) => area.name === 'left_slots')!.box[3] = 7.7;
  assert.ok(validateScene(scene).some((issue) => issue.message.includes('integer multiple')));
});

test('HTML is standalone SVG with slot and player geometry', () => {
  const scene = loadScene(examplePath);
  const html = generateParkingHtml(scene, 'Example');
  assert.match(html, /<svg/);
  assert.match(html, /left_slots/);
  assert.equal((html.match(/class="slot"/g) ?? []).length, 5);
  assert.match(html, /class="player"/);
  assert.ok(!html.includes('<script'));
});
