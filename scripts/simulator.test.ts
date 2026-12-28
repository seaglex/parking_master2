import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';
import { orientedRectangle, satContact } from '../src/core/geometry.ts';
import { isParked, parkingClearances } from '../src/core/parking.ts';
import { ParkingScene, parseParkConfig } from '../src/core/scene.ts';
import { Simulator } from '../src/core/simulator.ts';
import { parseVehicleConfig, VehicleModel } from '../src/core/vehicle.ts';

const vehicle = parseVehicleConfig(parse(readFileSync('assets/sedan1/vehicle_sedan.yaml', 'utf8')));
const scene = new ParkingScene(parseParkConfig(parse(readFileSync('assets/parks/example_lot.yaml', 'utf8'))));

test('vehicle moves straight at fixed speed', () => {
  const model = new VehicleModel(vehicle);
  let state = model.initialState({ x: 0, y: 0, heading: 0 });
  for (let i = 0; i < 60; i++) state = model.step(state, { gear: 1, steeringWheel: 0 }, 1 / 60);
  assert.ok(Math.abs(state.x - 1.2) < 1e-9);
  assert.ok(Math.abs(state.y) < 1e-9);
});

test('left steering turns toward positive Y and reaches measured full lock', () => {
  const model = new VehicleModel(vehicle);
  const steering = model.steering(540);
  assert.ok(Math.abs(steering.frontLeft - 39.7 * Math.PI / 180) < 1e-9);
  assert.ok(Math.abs(steering.frontRight - 32.7 * Math.PI / 180) < 1e-9);
  let state = model.initialState({ x: 0, y: 0, heading: 0 });
  state = model.step(state, { gear: 1, steeringWheel: 270 }, 0.1);
  assert.ok(state.y > 0 && state.heading > 0);
});

test('SAT separates touching boxes and detects overlap', () => {
  const a = orientedRectangle({ x: 0, y: 0 }, 0, 2, 2);
  const touching = orientedRectangle({ x: 2, y: 0 }, 0, 2, 2);
  const overlapping = orientedRectangle({ x: 1.5, y: 0 }, 0, 2, 2);
  assert.equal(satContact(a, touching), null);
  assert.ok(satContact(a, overlapping));
});

test('parking containment and four clearances use slot coordinates', () => {
  const slot = scene.slot('left_slots:0');
  const bodyCenter = (Math.min(...vehicle.body_outline.map((p) => p[0])) + Math.max(...vehicle.body_outline.map((p) => p[0]))) / 2;
  const model = new VehicleModel(vehicle);
  const state = model.initialState({ x: slot.center.x - bodyCenter, y: slot.center.y, heading: 0 });
  assert.ok(isParked(state, vehicle, slot));
  const clearances = parkingClearances(state, vehicle, slot);
  assert.ok(Math.abs(clearances.front - 0.335) < 1e-6);
  assert.ok(Math.abs(clearances.left - 0.385) < 1e-6);
});

test('wall contact stops forward penetration without bouncing', () => {
  const simulator = new Simulator(vehicle, scene);
  simulator.setPose({ x: 2.65, y: 4.0, heading: Math.PI / 2 });
  let hit = false;
  for (let i = 0; i < 180; i++) {
    const result = simulator.step({ gear: 1, steeringWheel: 0 });
    if (result.events.some((event) => event.kind === 'wall')) hit = true;
  }
  assert.ok(hit);
  assert.ok(simulator.state.y < 4.4);
  assert.ok(simulator.state.speed <= 1.2);
});

test('two simulators with identical action streams remain deterministic', () => {
  const a = new Simulator(vehicle, scene);
  const b = new Simulator(vehicle, scene);
  for (let tick = 0; tick < 300; tick++) {
    const action = { gear: tick < 200 ? 1 as const : -1 as const, steeringWheel: tick % 120 < 60 ? 180 : -90 };
    a.step(action);
    b.step(action);
  }
  assert.deepEqual(a.state, b.state);
});
