import * as THREE from 'three';
import { WORLD } from '../config.js';
import { STREAM_POINTS, streamDistance } from './terrainMath.js';

export function createStreamSystem(scene, getHeight) {
  const n = STREAM_POINTS.length;
  const positions = [];
  const uvs = [];
  const slopes = [];
  const indices = [];

  let prevY = 999;
  let accumLen = 0;
  let inletPoint = new THREE.Vector3(-56.8, 0.04, -52.0);

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = STREAM_POINTS[i];
    const pPrev = STREAM_POINTS[Math.max(0, i - 1)];
    const pNext = STREAM_POINTS[Math.min(n - 1, i + 1)];

    let tx = pNext[0] - pPrev[0];
    let tz = pNext[1] - pPrev[1];
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;
    // Perpendicular right vector
    const rx = -tz;
    const rz = tx;

    if (i > 0) {
      accumLen += Math.hypot(p[0] - STREAM_POINTS[i - 1][0], p[1] - STREAM_POINTS[i - 1][1]);
    }

    const bedH = getHeight(p[0], p[1]);
    let surfY = Math.min(prevY, bedH + 0.34);
    if (surfY < WORLD.WATER_LEVEL + 0.02) {
      surfY = WORLD.WATER_LEVEL + 0.015;
    }
    if (prevY > WORLD.WATER_LEVEL + 0.05 && surfY <= WORLD.WATER_LEVEL + 0.05) {
      inletPoint.set(p[0], WORLD.WATER_LEVEL + 0.04, p[1]);
    }
    const localSlope = i > 0 ? Math.max(0, (prevY - surfY) / Math.max(0.5, Math.hypot(p[0] - STREAM_POINTS[i - 1][0], p[1] - STREAM_POINTS[i - 1][1]))) : 0.35;
    prevY = surfY;

    // Stream widens smoothly toward lake mouth
    const halfW = 1.9 + t * 2.8 + Math.sin(t * 9.0) * 0.25;
    const lx = p[0] - rx * halfW;
    const lz = p[1] - rz * halfW;
    const rpx = p[0] + rx * halfW;
    const rpz = p[1] + rz * halfW;

    positions.push(lx, surfY, lz);
    positions.push(p[0], surfY + 0.04, p[1]);
    positions.push(rpx, surfY, rpz);

    uvs.push(0.0, accumLen * 0.18);
    uvs.push(0.5, accumLen * 0.18);
    uvs.push(1.0, accumLen * 0.18);

    slopes.push(localSlope, localSlope, localSlope);

    if (i < n - 1) {
      const a = i * 3;
      const b = (i + 1) * 3;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aSlope', new THREE.Float32BufferAttribute(slopes, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.6).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.92, 0.8) },
    uSkyColor: { value: new THREE.Color(0.58, 0.72, 0.84) },
    uFogColor: { value: new THREE.Color(0.60, 0.70, 0.78) },
    uFogDensity: { value: 0.0021 },
    uNightFactor: { value: 0.0 },
    uSeasonWinter: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aSlope;
      varying vec2 vUv;
      varying float vSlope;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vSlope = aSlope;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uNightFactor;
      uniform float uSeasonWinter;

      varying vec2 vUv;
      varying float vSlope;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }

      void main() {
        // Directional downhill flow accelerated by local slope (slows partially in deep winter freeze)
        float flowSpeed = (1.65 + clamp(vSlope * 2.8, 0.0, 1.8)) * (1.0 - uSeasonWinter * 0.38);
        vec2 fUv1 = vec2(vUv.x * 3.8, vUv.y * 1.4 - uTime * flowSpeed);
        vec2 fUv2 = vec2(vUv.x * 7.2 + 1.7, vUv.y * 2.8 - uTime * flowSpeed * 1.45);
        float n1 = noise(fUv1);
        float n2 = noise(fUv2);
        float streak = n1 * 0.62 + n2 * 0.38;

        // Soft bank edge fade
        float edge = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
        float bankFoam = smoothstep(0.45, 0.12, edge) * smoothstep(0.32, 0.78, streak);
        float rapidFoam = smoothstep(0.44 - clamp(vSlope * 0.45, 0.0, 0.25), 0.78, streak);
        float foam = clamp(max(bankFoam * 0.85, rapidFoam), 0.0, 1.0);

        vec3 N = normalize(vWorldNormal + vec3((n1 - 0.5) * 0.35, 0.0, (n2 - 0.5) * 0.35));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = 0.04 + 0.96 * pow(max(0.0, 1.0 - max(dot(N, V), 0.0)), 4.0);

        vec3 streamWater = mix(vec3(0.08, 0.19, 0.22), uSkyColor * 0.85, fresnel);
        streamWater *= (1.0 - uNightFactor * 0.78);
        vec3 foamCol = mix(vec3(0.86, 0.91, 0.95), uSunColor, 0.22) * (0.25 + 0.75 * (1.0 - uNightFactor * 0.82));

        // Sun glint on tumbling water
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 96.0) * 1.8 * smoothstep(-0.04, 0.22, uSunDir.y);

        vec3 col = mix(streamWater, foamCol, foam * 0.82) + uSunColor * spec;

        // Crystalline winter rim-ice shelf along cold stream banks
        float bankIce = smoothstep(0.46, 0.08, edge) * uSeasonWinter * smoothstep(0.22, 0.78, n2 * 0.7 + 0.3);
        vec3 iceTint = mix(vec3(0.68, 0.80, 0.90), vec3(0.90, 0.95, 0.99), n1) * (0.28 + 0.72 * (1.0 - uNightFactor * 0.80));
        col = mix(col, iceTint, bankIce * 0.86);

        float dist = length(cameraPosition - vWorldPos);
        float fog = clamp(1.0 - exp(-pow(max(0.0, dist * uFogDensity), 1.38)), 0.0, 0.94);
        col = mix(col, uFogColor, fog);

        // Fade smoothly at very top source & underwater mouth
        float endFade = smoothstep(0.0, 1.2, vUv.y) * smoothstep(-0.8, 0.15, vWorldPos.y);
        float alpha = smoothstep(0.0, 0.24, edge) * clamp(0.58 + foam * 0.38 + bankIce * 0.34, 0.0, 0.98) * endFade;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const streamMesh = new THREE.Mesh(geo, mat);
  streamMesh.renderOrder = 3;
  scene.add(streamMesh);

  let inletRippleTimer = 0;

  function update(dt, elapsed, skyState, weatherState, waterSystem, seasonState = null) {
    uniforms.uTime.value = elapsed;
    uniforms.uSunDir.value.copy(skyState.sunDir);
    uniforms.uSunColor.value.copy(skyState.sunColor);
    uniforms.uSkyColor.value.copy(skyState.horizonColor);
    uniforms.uFogColor.value.copy(skyState.fogColor);
    uniforms.uFogDensity.value = 0.0021 * weatherState.fogMult;
    const winterAmt = seasonState ? seasonState.winter : 0.0;
    uniforms.uNightFactor.value = skyState.nightFactor;
    uniforms.uSeasonWinter.value = winterAmt;

    // Periodic lake-inlet ripples where stream pours into the glacier lake
    inletRippleTimer -= dt;
    if (inletRippleTimer <= 0 && waterSystem) {
      inletRippleTimer = 0.62 + winterAmt * 0.45;
      waterSystem.addRipple(
        inletPoint.x + (Math.random() - 0.5) * 2.2,
        inletPoint.z + (Math.random() - 0.5) * 2.2,
        0.52,
        elapsed
      );
    }
  }

  function distanceTo(x, z) {
    return streamDistance(x, z).dist;
  }

  // Zero-allocation closest 3D point along the stream spline for HRTF PannerNode positioning
  function getClosestPoint(x, z, outVec) {
    let minD2 = 1e9;
    let bestX = inletPoint.x;
    let bestZ = inletPoint.z;
    const count = STREAM_POINTS.length;
    for (let i = 0; i < count - 1; i++) {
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
        bestX = px;
        bestZ = pz;
      }
    }
    const y = Math.max(WORLD.WATER_LEVEL + 0.15, getHeight(bestX, bestZ) + 0.35);
    outVec.set(bestX, y, bestZ);
    return Math.sqrt(minD2);
  }

  return {
    streamMesh,
    inletPoint,
    distanceTo,
    getClosestPoint,
    update,
  };
}
