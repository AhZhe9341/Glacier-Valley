import { WORLD, PIER, CABIN, CAIRN_SPOTS } from '../config.js';

export const STREAM_CTRL = [
  [-114.0, -124.0],
  [-99.0, -106.0],
  [-86.0, -90.0],
  [-75.0, -76.0],
  [-65.0, -64.0],
  [-57.0, -52.0],
  [-51.0, -44.0],
];

export function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uy = fy * fy * (3.0 - 2.0 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm(x, y, octaves = 5) {
  let val = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(px * freq, py * freq);
    const nx = 0.8 * px - 0.6 * py;
    const ny = 0.6 * px + 0.8 * py;
    px = nx;
    py = ny;
    freq *= 2.03;
    amp *= 0.5;
  }
  return val;
}

export function ridged(x, y, octaves = 4) {
  let val = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  let weight = 1.0;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(valueNoise(px * freq, py * freq) * 2.0 - 1.0);
    n = n * n * weight;
    weight = Math.max(0.2, Math.min(1.0, n * 1.8));
    val += n * amp;
    const nx = 0.8 * px - 0.6 * py;
    const ny = 0.6 * px + 0.8 * py;
    px = nx;
    py = ny;
    freq *= 2.1;
    amp *= 0.48;
  }
  return val;
}

export function smoothstep(e0, e1, x) {
  const t = Math.max(0.0, Math.min(1.0, (x - e0) / (e1 - e0)));
  return t * t * (3.0 - 2.0 * t);
}

function buildStreamSpline(pts, samplesPerSeg = 8) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[Math.min(n - 1, i + 1)];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

export const STREAM_POINTS = buildStreamSpline(STREAM_CTRL, 8);

export function streamDistance(x, z) {
  let minD2 = 1e9;
  let bestT = 0.0;
  const n = STREAM_POINTS.length;
  for (let i = 0; i < n - 1; i++) {
    const ax = STREAM_POINTS[i][0];
    const az = STREAM_POINTS[i][1];
    const bx = STREAM_POINTS[i + 1][0];
    const bz = STREAM_POINTS[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const u = Math.max(0.0, Math.min(1.0, ((x - ax) * dx + (z - az) * dz) / (l2 + 1e-6)));
    const px = ax + u * dx;
    const pz = az + u * dz;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < minD2) {
      minD2 = d2;
      bestT = (i + u) / (n - 1);
    }
  }
  return { dist: Math.sqrt(minD2), t: bestT };
}

export function streamTargetBed(t) {
  return 36.0 * Math.pow(1.0 - t, 2.15) - 1.1 * t * t;
}

export function sampleBaseHeight(x, z) {
  const angle = Math.atan2(z, x);
  const lakeWarp =
    1.0 +
    0.14 * Math.sin(angle * 2.0 + 0.6) +
    0.09 * Math.cos(angle * 3.0 - 0.8) +
    0.06 * Math.sin(angle * 5.0 + 1.2);
  const r = Math.hypot(x * 0.94, z * 1.06) / (56.0 * lakeWarp);

  const basin = -11.5 * (1.0 - smoothstep(0.0, 1.08, r));
  const shoreShelf = smoothstep(0.85, 1.28, r) * 3.2;

  const mMask = smoothstep(1.02, 2.75, r);
  const ridgeVal = ridged(x * 0.0085 + 3.1, z * 0.0085 - 2.4, 4);
  const fbmVal = fbm(x * 0.011 - 1.7, z * 0.011 + 4.2, 5);
  const detail = (fbm(x * 0.042 + 8.3, z * 0.042 - 5.1, 3) - 0.5) * 2.6;

  const northBoost = 1.0 + 0.52 * smoothstep(30.0, -150.0, z);
  const mountains = mMask * (ridgeVal * 68.0 + fbmVal * 28.0) * northBoost;

  const meadowDist = Math.hypot(x - 14.0, z - 66.0);
  const meadowFlat = 1.0 - smoothstep(12.0, 42.0, meadowDist);

  let h = basin + shoreShelf + mountains + detail * smoothstep(0.75, 1.35, r);
  if (meadowFlat > 0.001 && r > 0.85) {
    const targetMeadow = Math.max(-0.5, (r - 0.96) * 9.5);
    h = h * (1.0 - meadowFlat * 0.65) + targetMeadow * (meadowFlat * 0.65);
  }

  // Carve monotonic glacial stream gully in NW quadrant
  if (x < -30 && z < -24) {
    const { dist: sd, t: st } = streamDistance(x, z);
    if (sd < 18.0) {
      const halfW = 2.2 + st * 2.2;
      const blend = 1.0 - smoothstep(halfW * 0.55, halfW * 3.2, sd);
      const bed = streamTargetBed(st) + (sd / (halfW * 3.2)) * 2.4;
      const carved = Math.min(h, bed);
      h = h * (1.0 - blend) + carved * blend;
    }
  }
  return h;
}

export function sampleSlope(x, z, eps = 0.75) {
  const hx = (sampleBaseHeight(x + eps, z) - sampleBaseHeight(x - eps, z)) / (2 * eps);
  const hz = (sampleBaseHeight(x, z + eps) - sampleBaseHeight(x, z - eps)) / (2 * eps);
  return Math.hypot(hx, hz);
}

// IEEE-754 float32 to float16 encoder for WebGL2 core-filterable RGBA16F DataTexture
const _f32 = new Float32Array(1);
const _u32 = new Uint32Array(_f32.buffer);
export function floatToHalf(val) {
  _f32[0] = val;
  const x = _u32[0];
  let bits = (x >> 16) & 0x8000;
  let m = (x >> 12) & 0x07ff;
  const e = (x >> 23) & 0xff;
  if (e < 103) return bits;
  if (e > 142) {
    bits |= 0x7c00;
    bits |= ((e === 255) ? 0 : 1) && (x & 0x007fffff);
    return bits;
  }
  if (e < 113) {
    m |= 0x0800;
    bits |= (m >> (114 - e)) + ((m >> (113 - e)) & 1);
    return bits;
  }
  bits |= ((e - 112) << 10) | (m >> 1);
  bits += m & 1;
  return bits;
}

function splatAO(aoGrid, size, worldX, worldZ, radius, strength) {
  const half = WORLD.HALF_SIZE;
  const step = WORLD.TERRAIN_SIZE / (size - 1);
  const cx = (worldX + half) / step;
  const cz = (worldZ + half) / step;
  const rCells = Math.ceil(radius / step);
  const minX = Math.max(0, Math.floor(cx - rCells));
  const maxX = Math.min(size - 1, Math.ceil(cx + rCells));
  const minZ = Math.max(0, Math.floor(cz - rCells));
  const maxZ = Math.min(size - 1, Math.ceil(cz + rCells));
  const invR2 = 1.0 / (radius * radius);

  for (let iz = minZ; iz <= maxZ; iz++) {
    const wz = -half + iz * step;
    const dz = wz - worldZ;
    for (let ix = minX; ix <= maxX; ix++) {
      const wx = -half + ix * step;
      const dx = wx - worldX;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      const falloff = 1.0 - d2 * invR2;
      const occ = 1.0 - strength * falloff * falloff;
      const idx = iz * size + ix;
      if (occ < aoGrid[idx]) aoGrid[idx] = occ;
    }
  }
}

function isNearPier(x, z) {
  return Math.abs(x - PIER.x) < 5.5 && z > PIER.zEnd - 4.0 && z < PIER.rampEndZ + 5.5;
}

function isNearCabin(x, z) {
  return Math.hypot(x - CABIN.x, z - CABIN.z) < CABIN.clearRadius;
}

export function generateTerrainPayload() {
  const segs = WORLD.GRID_SEGMENTS;
  const vCount = (segs + 1) * (segs + 1);
  const heights = new Float32Array(vCount);
  const step = WORLD.TERRAIN_SIZE / segs;

  // 1. Vertex heightfield
  for (let iz = 0; iz <= segs; iz++) {
    const wz = -WORLD.HALF_SIZE + iz * step;
    for (let ix = 0; ix <= segs; ix++) {
      const wx = -WORLD.HALF_SIZE + ix * step;
      heights[iz * (segs + 1) + ix] = sampleBaseHeight(wx, wz);
    }
  }

  // Bilinear helper on exact generated mesh grid
  const queryGrid = (x, z) => {
    const gx = Math.max(0, Math.min(segs - 0.001, (x + WORLD.HALF_SIZE) / step));
    const gz = Math.max(0, Math.min(segs - 0.001, (z + WORLD.HALF_SIZE) / step));
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const w = segs + 1;
    const h00 = heights[iz * w + ix];
    const h10 = heights[iz * w + ix + 1];
    const h01 = heights[(iz + 1) * w + ix];
    const h11 = heights[(iz + 1) * w + ix + 1];
    return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
  };

  const rand = seededRand(20261224);

  // 2. Two-tier LOD Spruce Forest (Near/Mid ~920 + Far Impostors ~1900)
  const nearTrees = []; // [x, y, z, scale, rotY, tint]
  const farTrees = [];
  let attempts = 0;
  while ((nearTrees.length < 920 || farTrees.length < 1900) && attempts < 24000) {
    attempts++;
    const x = (rand() - 0.5) * (WORLD.TERRAIN_SIZE - 26);
    const z = (rand() - 0.5) * (WORLD.TERRAIN_SIZE - 26);
    if (isNearPier(x, z) || isNearCabin(x, z)) continue;

    // Exclude stream channel
    if (x < -30 && z < -24) {
      const { dist: sd, t: st } = streamDistance(x, z);
      const streamHalf = 2.6 + st * 2.4;
      if (sd < streamHalf + 2.2) continue;
    }

    const y = queryGrid(x, z);
    if (y < 1.35 || y > 34.5) continue;

    const slope = sampleSlope(x, z, 1.0);
    if (slope > 0.68) continue;

    // Natural forest clumping via low-freq noise
    const clump = fbm(x * 0.025 + 5.2, z * 0.025 - 3.1, 3);
    if (clump < 0.36 && rand() > 0.28) continue;

    const distCenter = Math.hypot(x, z);
    const scale = (0.72 + rand() * 0.78) * (1.0 - smoothstep(22.0, 35.0, y) * 0.35);
    const rotY = rand() * Math.PI * 2;
    const tint = rand();

    if (distCenter < 118.0 && nearTrees.length < 920) {
      nearTrees.push(x, y - 0.22, z, scale, rotY, tint);
    } else if (distCenter >= 112.0 && farTrees.length < 1900) {
      farTrees.push(x, y - 0.25, z, scale * 1.08, rotY, tint);
    }
  }

  // 3. Weathered Alpine Boulders (~540, including shoreline & stream banks)
  const boulders = []; // [x, y, z, sx, sy, sz, rx, ry, rz, shade]
  attempts = 0;
  while (boulders.length < 540 && attempts < 14000) {
    attempts++;
    let x, z;
    let isStreamRock = false;
    if (boulders.length < 95) {
      // Cluster smooth boulders along the glacial stream banks
      const idx = Math.floor(rand() * (STREAM_POINTS.length - 1));
      const p = STREAM_POINTS[idx];
      const side = rand() > 0.5 ? 1 : -1;
      const offset = 2.0 + rand() * 4.2;
      const ang = rand() * Math.PI * 2;
      x = p[0] + Math.cos(ang) * offset * side;
      z = p[1] + Math.sin(ang) * offset * side;
      isStreamRock = true;
    } else {
      x = (rand() - 0.5) * (WORLD.TERRAIN_SIZE - 30);
      z = (rand() - 0.5) * (WORLD.TERRAIN_SIZE - 30);
    }
    if (isNearPier(x, z) || isNearCabin(x, z)) continue;
    const y = queryGrid(x, z);
    if (!isStreamRock && (y < -1.2 || y > 48.0)) continue;
    if (isStreamRock && y < -0.9) continue;

    const slope = sampleSlope(x, z, 1.0);
    const nearShore = y > -0.9 && y < 3.0;
    if (!nearShore && !isStreamRock && slope < 0.22 && rand() > 0.22) continue;

    const baseScale = isStreamRock
      ? 0.45 + rand() * 0.95
      : nearShore
        ? 0.5 + rand() * 1.35
        : 0.9 + rand() * 2.4;
    const sx = baseScale * (0.8 + rand() * 0.6);
    const sy = baseScale * (0.52 + rand() * 0.45);
    const sz = baseScale * (0.8 + rand() * 0.6);
    boulders.push(
      x,
      y - sy * 0.34,
      z,
      sx,
      sy,
      sz,
      (rand() - 0.5) * 0.45,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.45,
      rand()
    );
  }

  // 4. Alpine Grass Tufts (~6400)
  const grass = []; // [x, y, z, scale, rotY, dryTint]
  attempts = 0;
  while (grass.length < 6400 && attempts < 24000) {
    attempts++;
    const x = (rand() - 0.5) * 260;
    const z = (rand() - 0.5) * 260;
    if (isNearPier(x, z) || isNearCabin(x, z)) continue;
    if (x < -30 && z < -24) {
      const { dist: sd, t: st } = streamDistance(x, z);
      if (sd < 2.8 + st * 2.2) continue;
    }
    const y = queryGrid(x, z);
    if (y < 0.85 || y > 22.0) continue;
    const slope = sampleSlope(x, z, 0.8);
    if (slope > 0.54) continue;
    const scale = 0.65 + rand() * 0.85;
    grass.push(x, y - 0.04, z, scale, rand() * Math.PI * 2, rand());
  }

  // 5. Fallen Driftwood / Deadwood Logs (16 grounded shoreline & woodland logs)
  const logs = []; // [x, y, z, length, radius, rotY, tilt]
  attempts = 0;
  while (logs.length < 16 && attempts < 2000) {
    attempts++;
    const ang = rand() * Math.PI * 2;
    const dist = 54 + rand() * 44;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    if (isNearPier(x, z) || isNearCabin(x, z)) continue;
    const y = queryGrid(x, z);
    if (y < 0.25 || y > 12.0) continue;
    const slope = sampleSlope(x, z, 1.2);
    if (slope > 0.34) continue;
    const rotY = rand() * Math.PI * 2;
    const len = 3.2 + rand() * 3.4;
    const rad = 0.16 + rand() * 0.14;
    // Compute tilt along log axis so both ends hug terrain
    const dx = Math.cos(rotY) * (len * 0.45);
    const dz = Math.sin(rotY) * (len * 0.45);
    const hA = queryGrid(x - dx, z - dz);
    const hB = queryGrid(x + dx, z + dz);
    const tilt = Math.atan2(hB - hA, len * 0.9);
    logs.push(x, (hA + hB) * 0.5 + rad * 0.42, z, len, rad, rotY, tilt);
  }

  // 6. High-res 512x512 RGBA16F Data Texture:
  //    R = world height (for heightmap self-shadowing + water depth)
  //    G = stream wetness mask [0..1]
  //    B = baked ground Contact AO [0..1] (trees, boulders, logs, cairns, pier)
  //    A = terrain slope [0..1]
  const texSize = WORLD.DATA_TEX_SIZE;
  const aoGrid = new Float32Array(texSize * texSize);
  aoGrid.fill(1.0);

  // Bake Contact AO for near/mid trees
  for (let i = 0; i < nearTrees.length; i += 6) {
    const tx = nearTrees[i];
    const tz = nearTrees[i + 2];
    const sc = nearTrees[i + 3];
    splatAO(aoGrid, texSize, tx, tz, 2.8 * sc, 0.58);
  }
  // Bake Contact AO for far trees
  for (let i = 0; i < farTrees.length; i += 6) {
    const tx = farTrees[i];
    const tz = farTrees[i + 2];
    const sc = farTrees[i + 3];
    splatAO(aoGrid, texSize, tx, tz, 3.1 * sc, 0.52);
  }
  // Bake Contact AO for boulders
  for (let i = 0; i < boulders.length; i += 10) {
    const bx = boulders[i];
    const bz = boulders[i + 2];
    const rad = Math.max(boulders[i + 3], boulders[i + 5]) * 1.45;
    splatAO(aoGrid, texSize, bx, bz, Math.max(1.4, rad), 0.62);
  }
  // Bake Contact AO for fallen logs
  for (let i = 0; i < logs.length; i += 7) {
    const lx = logs[i];
    const lz = logs[i + 2];
    const len = logs[i + 3];
    const ry = logs[i + 5];
    for (let k = -1; k <= 1; k++) {
      splatAO(aoGrid, texSize, lx + Math.cos(ry) * len * 0.32 * k, lz + Math.sin(ry) * len * 0.32 * k, 1.35, 0.45);
    }
  }
  // Bake Contact AO for cairns & pier shore abutment
  for (const [cx, cz] of CAIRN_SPOTS) {
    splatAO(aoGrid, texSize, cx, cz, 1.7, 0.52);
  }
  splatAO(aoGrid, texSize, PIER.x, PIER.zStart, 2.8, 0.42);
  splatAO(aoGrid, texSize, PIER.x, PIER.rampEndZ, 2.4, 0.35);
  splatAO(aoGrid, texSize, CABIN.x, CABIN.z, 5.8, 0.64);

  const dataTex = new Uint16Array(texSize * texSize * 4);
  const texStep = WORLD.TERRAIN_SIZE / (texSize - 1);
  for (let iz = 0; iz < texSize; iz++) {
    const wz = -WORLD.HALF_SIZE + iz * texStep;
    for (let ix = 0; ix < texSize; ix++) {
      const wx = -WORLD.HALF_SIZE + ix * texStep;
      const h = queryGrid(wx, wz);
      let streamWet = 0.0;
      if (wx < -30 && wz < -24) {
        const { dist: sd, t: st } = streamDistance(wx, wz);
        const halfW = 2.4 + st * 2.3;
        streamWet = 1.0 - smoothstep(halfW * 0.5, halfW * 2.1, sd);
      }
      const slope = Math.min(1.0, sampleSlope(wx, wz, 1.0));
      const idx4 = (iz * texSize + ix) * 4;
      dataTex[idx4] = floatToHalf(h);
      dataTex[idx4 + 1] = floatToHalf(streamWet);
      dataTex[idx4 + 2] = floatToHalf(aoGrid[iz * texSize + ix]);
      dataTex[idx4 + 3] = floatToHalf(slope);
    }
  }

  return {
    heights,
    dataTex,
    nearTrees: new Float32Array(nearTrees),
    farTrees: new Float32Array(farTrees),
    boulders: new Float32Array(boulders),
    grass: new Float32Array(grass),
    logs: new Float32Array(logs),
  };
}
