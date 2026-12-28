/// <reference types="vite/client" />

import type { ParkingGame } from './game.ts';

declare global {
  interface Window {
    ParkingMaster: ParkingGame;
  }
}

export {};
