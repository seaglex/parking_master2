import { parse } from 'yaml';
import { fetchYamlText } from './assets.ts';
import { ParkingScene, parseParkConfig } from './core/scene.ts';
import { Simulator } from './core/simulator.ts';
import { parseVehicleConfig } from './core/vehicle.ts';
import { ParkingGame } from './game.ts';
import { EnvironmentView } from './view/environment.ts';
import { SceneView } from './view/scene-view.ts';
import { VehicleView } from './view/vehicle.ts';

async function bootstrap(): Promise<void> {
  try {
    const [parkYaml, vehicleYaml] = await Promise.all([
      fetchYamlText('parks/example_lot.yaml'),
      fetchYamlText('sedan1/vehicle_sedan.yaml'),
    ]);
    const scene = new ParkingScene(parseParkConfig(parse(parkYaml)));
    const vehicle = parseVehicleConfig(parse(vehicleYaml));
    const simulator = new Simulator(vehicle, scene);
    const [environment, player] = await Promise.all([
      EnvironmentView.create(scene),
      VehicleView.load(vehicle),
    ]);
    const view = new SceneView(document.getElementById('viewport')!, scene, vehicle, player, environment);
    const game = new ParkingGame(simulator, view);
    game.start();
    game.ui.loading(true);
    Object.assign(window, { ParkingMaster: game });
  } catch (error) {
    console.error(error);
    const loading = document.getElementById('loading')!;
    loading.innerHTML = `<strong>加载失败</strong><span>${error instanceof Error ? error.message : String(error)}</span>`;
  }
}

void bootstrap();
