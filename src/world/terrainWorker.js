import { generateTerrainPayload } from './terrainMath.js';

self.onmessage = () => {
  const payload = generateTerrainPayload();
  self.postMessage(payload, [
    payload.heights.buffer,
    payload.dataTex.buffer,
    payload.nearTrees.buffer,
    payload.farTrees.buffer,
    payload.boulders.buffer,
    payload.grass.buffer,
    payload.logs.buffer,
  ]);
};
