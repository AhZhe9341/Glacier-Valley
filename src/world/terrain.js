import * as THREE from 'three';
import { WORLD } from '../config.js';
import { generateTerrainPayload } from './terrainMath.js';
import { SHARED_CLOUD_GLSL } from '../env/skyAndLight.js';

export async function loadTerrainPayload() {
  try {
    return await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./terrainWorker.js', import.meta.url), { type: 'module' });
      const timeout = setTimeout(() => {
        worker.terminate();
        reject(new Error('Worker timeout'));
      }, 8000);
      worker.onmessage = (e) => {
        clearTimeout(timeout);
        worker.terminate();
        resolve({ payload: e.data, source: 'Worker' });
      };
      worker.onerror = (err) => {
        clearTimeout(timeout);
        worker.terminate();
        reject(err);
      };
      worker.postMessage({ start: true });
    });
  } catch {
    return { payload: generateTerrainPayload(), source: 'Main' };
  }
}

export function createTerrainSystem(scene, payload) {
  const { heights, dataTex, boulders } = payload;
  const segs = WORLD.GRID_SEGMENTS;
  const step = WORLD.TERRAIN_SIZE / segs;

  // 1. Build 512x512 RGBA16F DataTexture shared with Terrain, Water, and Stream
  const terrainDataTexture = new THREE.DataTexture(
    dataTex,
    WORLD.DATA_TEX_SIZE,
    WORLD.DATA_TEX_SIZE,
    THREE.RGBAFormat,
    THREE.HalfFloatType
  );
  terrainDataTexture.minFilter = THREE.LinearFilter;
  terrainDataTexture.magFilter = THREE.LinearFilter;
  terrainDataTexture.wrapS = THREE.ClampToEdgeWrapping;
  terrainDataTexture.wrapT = THREE.ClampToEdgeWrapping;
  terrainDataTexture.generateMipmaps = false;
  terrainDataTexture.needsUpdate = true;

  // Exact bilinear terrain height query matching rendered geometry
  function getHeight(x, z) {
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
  }

  function getSlope(x, z) {
    const eps = 0.8;
    const hx = (getHeight(x + eps, z) - getHeight(x - eps, z)) / (2 * eps);
    const hz = (getHeight(x, z + eps) - getHeight(x, z - eps)) / (2 * eps);
    return Math.hypot(hx, hz);
  }

  // 2. Build Terrain BufferGeometry
  const geo = new THREE.PlaneGeometry(WORLD.TERRAIN_SIZE, WORLD.TERRAIN_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const posAttr = geo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    posAttr.setY(i, heights[i]);
  }
  geo.computeVertexNormals();

  // 3. Physically-grounded Alpine Terrain Shader (Heightmap Self-Shadowing + Triplanar Granite + Cloud Shadows + Baked Contact AO)
  const uniforms = {
    uTerrainData: { value: terrainDataTexture },
    uTerrainSize: { value: WORLD.TERRAIN_SIZE },
    uWaterLevel: { value: WORLD.WATER_LEVEL },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.6).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.94, 0.86) },
    uSkyColor: { value: new THREE.Color(0.55, 0.72, 0.88) },
    uFogColor: { value: new THREE.Color(0.60, 0.70, 0.78) },
    uFogDensity: { value: 0.0024 },
    uTime: { value: 0 },
    uWindSpeed: { value: 0.45 },
    uCloudCover: { value: 0.34 },
    uCloudDarkness: { value: 0.0 },
    uWetness: { value: 0.0 },
    uSnowLineDrop: { value: 0.0 },
    uNightFactor: { value: 0.0 },
    uLightningFlash: { value: 0.0 },
    uShadowSteps: { value: 10 },
    uSeasonAutumn: { value: 0.0 },
    uSeasonWinter: { value: 0.0 },
  };

  const terrainMat = new THREE.MeshStandardMaterial({
    roughness: 0.92,
    metalness: 0.02,
  });

  terrainMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTerrainData;
        uniform float uTerrainSize;
        uniform float uWaterLevel;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uTime;
        uniform float uWindSpeed;
        uniform float uCloudCover;
        uniform float uCloudDarkness;
        uniform float uWetness;
        uniform float uSnowLineDrop;
        uniform float uNightFactor;
        uniform float uLightningFlash;
        uniform int uShadowSteps;
        uniform float uSeasonAutumn;
        uniform float uSeasonWinter;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        ${SHARED_CLOUD_GLSL}

        vec2 worldToDataUv(vec2 xz) {
          return xz / uTerrainSize + 0.5;
        }

        // Procedural Triplanar granite micro-detail preventing steep cliff stretching
        float triplanarGranite(vec3 wp, vec3 n) {
          vec3 w = pow(abs(n), vec3(4.0));
          w /= max(0.0001, w.x + w.y + w.z);
          float xy = cFbm(wp.xy * vec2(0.18, 0.34));
          float zy = cFbm(wp.zy * vec2(0.18, 0.34));
          float xz = cFbm(wp.xz * 0.22);
          return xy * w.z + zy * w.x + xz * w.y;
        }

        // 14-step GPU Heightmap Self-Shadowing for authentic long-range alpine ridge shadows
        float computeTerrainSelfShadow(vec3 wp, vec3 sunDir) {
          if (sunDir.y <= 0.015) return 0.35;
          vec3 rayDir = normalize(sunDir);
          float shadow = 1.0;
          float t = 2.6;
          for (int i = 0; i < 14; i++) {
            if (i >= uShadowSteps) break;
            vec3 sampleP = wp + rayDir * t;
            vec2 suv = worldToDataUv(sampleP.xz);
            if (suv.x <= 0.005 || suv.x >= 0.995 || suv.y <= 0.005 || suv.y >= 0.995) break;
            float h = texture2D(uTerrainData, suv).r;
            float diff = h - sampleP.y;
            if (diff > 0.0) {
              shadow = min(shadow, clamp(1.0 - diff / (1.8 + t * 0.095), 0.16, 1.0));
            }
            t += 2.8 + float(i) * 1.45;
          }
          return smoothstep(0.12, 0.95, shadow);
        }
        `
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 duv = worldToDataUv(vWorldPos.xz);
        vec4 tData = texture2D(uTerrainData, duv);
        float streamWet = tData.g;
        float groundAO = tData.b;

        vec3 wN = normalize(vWorldNorm);
        float slope = 1.0 - clamp(wN.y, 0.0, 1.0);
        float h = vWorldPos.y;

        // Multi-scale natural noise
        float macro = cFbm(vWorldPos.xz * 0.022);
        float micro = cFbm(vWorldPos.xz * 0.24);
        float granite = triplanarGranite(vWorldPos, wN);
        float strata = sin(vWorldPos.y * 0.95 + granite * 5.2) * 0.5 + 0.5;

        // Natural alpine material palette (restrained, grounded photography tones)
        vec3 lakeBed = mix(vec3(0.14, 0.13, 0.11), vec3(0.24, 0.21, 0.17), micro);
        vec3 gravelShore = mix(vec3(0.28, 0.27, 0.24), vec3(0.41, 0.39, 0.35), granite);
        vec3 meadowLush = mix(vec3(0.15, 0.22, 0.11), vec3(0.24, 0.29, 0.14), macro);
        vec3 meadowDry = mix(vec3(0.28, 0.26, 0.15), vec3(0.35, 0.31, 0.19), micro);
        // Autumn golden tundra & russet alpine heather palette
        vec3 autumnGold = mix(vec3(0.36, 0.24, 0.10), vec3(0.44, 0.31, 0.13), macro);
        vec3 autumnRusset = mix(vec3(0.34, 0.16, 0.09), vec3(0.28, 0.18, 0.11), micro);
        meadowLush = mix(meadowLush, autumnGold, uSeasonAutumn * 0.88);
        meadowDry = mix(meadowDry, autumnRusset, uSeasonAutumn * 0.85);
        // Winter frosted dormant tundra under snowpack
        vec3 winterTundra = mix(vec3(0.22, 0.22, 0.21), vec3(0.34, 0.35, 0.36), micro);
        meadowLush = mix(meadowLush, winterTundra, uSeasonWinter * 0.85);
        meadowDry = mix(meadowDry, winterTundra, uSeasonWinter * 0.85);
        vec3 grassCol = mix(meadowLush, meadowDry, smoothstep(0.42, 0.78, macro * 0.75 + micro * 0.35));
        vec3 earthRoot = mix(vec3(0.16, 0.13, 0.10), vec3(0.23, 0.19, 0.14), micro);
        vec3 rockDark = mix(vec3(0.16, 0.17, 0.19), vec3(0.27, 0.28, 0.30), strata);
        vec3 rockLight = mix(vec3(0.32, 0.33, 0.34), vec3(0.45, 0.44, 0.42), granite);
        vec3 rockCol = mix(rockDark, rockLight, smoothstep(0.32, 0.72, granite));
        vec3 snowCol = mix(vec3(0.78, 0.84, 0.90), vec3(0.95, 0.97, 0.99), micro);

        // Layer blending by elevation & slope
        vec3 albedo = lakeBed;
        albedo = mix(albedo, gravelShore, smoothstep(-1.6, 0.85, h));
        albedo = mix(albedo, grassCol, smoothstep(1.2, 3.6, h) * (1.0 - smoothstep(0.24, 0.48, slope)));

        // Expose rocky river stones along stream gully
        albedo = mix(albedo, mix(rockDark, gravelShore, 0.45), streamWet * 0.82);

        // Exposed granite cliffs on steep slopes & high elevation
        float rockMask = clamp(smoothstep(0.20, 0.44, slope) + smoothstep(23.0, 42.0, h) * 0.78, 0.0, 1.0);
        albedo = mix(albedo, rockCol, rockMask);

        // Ground Contact AO shifts grass to rich dark humus/soil right under trees & boulders!
        float rootSoil = clamp((1.0 - groundAO) * 1.45, 0.0, 0.85);
        albedo = mix(albedo, earthRoot, rootSoil * (1.0 - rockMask * 0.55));
        albedo *= mix(0.46, 1.0, groundAO);

        // Dynamic alpine snowline (responds to weather snowLineDrop + north-facing pockets)
        float snowLine = 31.0 - uSnowLineDrop + (macro - 0.5) * 9.0 + wN.z * 3.5;
        float snowMask = smoothstep(snowLine, snowLine + 9.5, h) * (1.0 - smoothstep(0.38, 0.66, slope));
        if (uSnowLineDrop > 2.0 || uSeasonWinter > 0.05) {
          float dustSnow = smoothstep(4.0 - uSeasonWinter * 2.9, 26.0 - uSeasonWinter * 16.0, h)
                         * (1.0 - smoothstep(0.32, 0.62, slope))
                         * clamp(uSnowLineDrop / 17.5, 0.0, 1.15) * (0.55 + uSeasonWinter * 0.42);
          snowMask = clamp(max(snowMask, dustSnow), 0.0, 1.0);
        }
        albedo = mix(albedo, snowCol, snowMask);

        // Wet shoreline band (0.0m - 0.9m) + stream banks + rain wetness
        float shoreWet = (1.0 - smoothstep(-0.2, 0.95, h)) * smoothstep(-3.0, -0.1, h);
        float totalWet = clamp(max(max(shoreWet, streamWet * 0.9), uWetness * (1.0 - snowMask * 0.85)), 0.0, 1.0);
        albedo *= mix(1.0, 0.58, totalWet);

        diffuseColor.rgb = albedo;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rMicro = cFbm(vWorldPos.xz * 0.35);
        float rShoreWet = (1.0 - smoothstep(-0.2, 0.95, vWorldPos.y)) * smoothstep(-3.0, -0.1, vWorldPos.y);
        float rStreamWet = texture2D(uTerrainData, worldToDataUv(vWorldPos.xz)).g;
        float rSnow = smoothstep(31.0 - uSnowLineDrop, 40.0 - uSnowLineDrop, vWorldPos.y) * (1.0 - smoothstep(0.38, 0.66, 1.0 - normalize(vWorldNorm).y));
        float rWet = clamp(max(max(rShoreWet, rStreamWet * 0.9), uWetness * (1.0 - rSnow * 0.85)), 0.0, 1.0);
        roughnessFactor = mix(0.88 + rMicro * 0.1, 0.26, rWet);
        roughnessFactor = mix(roughnessFactor, 0.48, rSnow * 0.65);
        `
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // 1. Long-range Heightmap Self-Shadowing across distant alpine ridges
        float hmShadow = computeTerrainSelfShadow(vWorldPos, uSunDir);
        // 2. Shared FBM Moving Cloud Shadows projecting onto the valley
        float cloudHitY = max(25.0, 260.0 - vWorldPos.y);
        vec2 cloudProjXZ = vWorldPos.xz + uSunDir.xz * (cloudHitY / max(0.22, uSunDir.y));
        float cDens = sampleCloudDensity(cloudProjXZ, uTime, uWindSpeed, uCloudCover);
        float cloudShadow = 1.0 - cDens * (0.58 + uCloudDarkness * 0.22) * (1.0 - uNightFactor * 0.8);

        float macroShadow = hmShadow * cloudShadow;
        reflectedLight.directDiffuse *= macroShadow;
        reflectedLight.directSpecular *= macroShadow;
        // Subtle sky bounce fill inside deep ridge shadows so shadows stay photographic, never crushed black
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uSkyColor * (1.0 - hmShadow) * 0.10 * (1.0 - uNightFactor * 0.85);

        // View-dependent sunlit alpine Snow Glint micro-crystals (crisp winter diamond sparkles)
        float glintSnowLine = 31.0 - uSnowLineDrop + (cFbm(vWorldPos.xz * 0.022) - 0.5) * 9.0 + normalize(vWorldNorm).z * 3.5;
        float glintSlope = 1.0 - clamp(normalize(vWorldNorm).y, 0.0, 1.0);
        float glintMask = smoothstep(glintSnowLine, glintSnowLine + 8.0, vWorldPos.y) * (1.0 - smoothstep(0.38, 0.65, glintSlope));
        glintMask = max(glintMask, uSeasonWinter * smoothstep(2.0, 10.0, vWorldPos.y) * (1.0 - smoothstep(0.32, 0.60, glintSlope)) * 0.85);
        if (glintMask > 0.2 && uSunDir.y > 0.06 && uNightFactor < 0.5) {
          vec3 gView = normalize(cameraPosition - vWorldPos);
          vec3 gHalf = normalize(normalize(uSunDir) + gView);
          float gDistFade = 1.0 - smoothstep(14.0, 58.0, length(cameraPosition - vWorldPos));
          vec2 gCell = floor(vWorldPos.xz * 6.5 + gView.xz * 2.2);
          float gSpark = step(0.986, cHash(gCell));
          float gAlign = pow(max(0.0, dot(normalize(vWorldNorm), gHalf)), 12.0);
          reflectedLight.directSpecular += uSunColor * gSpark * gAlign * glintMask * macroShadow * gDistFade * (1.0 - uCloudDarkness * 0.8) * 1.85;
        }
        `
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Dual atmospheric perspective: exponential distance fog + valley height fog
        float distCam = length(cameraPosition - vWorldPos);
        float heightFog = exp(-max(0.0, vWorldPos.y - 1.5) * 0.048);
        float fogAmt = 1.0 - exp(-pow(max(0.0, distCam * uFogDensity * (0.72 + heightFog * 0.85)), 1.38));
        fogAmt = clamp(fogAmt, 0.0, 0.94);
        vec3 fogTint = mix(uFogColor, uSunColor * 0.85 + uFogColor * 0.35, pow(max(dot(normalize(vWorldPos - cameraPosition), uSunDir), 0.0), 4.0) * 0.25 * (1.0 - uNightFactor));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, fogAmt);
        #include <dithering_fragment>
        `
      );
  };

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 4. Instanced Weathered Alpine Boulders with Grounded Base Contact AO + Moss/Earth Blending
  const rockGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const rPos = rockGeo.attributes.position;
  const rCols = new Float32Array(rPos.count * 3);
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    const z = rPos.getZ(i);
    const n =
      Math.sin(x * 3.1 + y * 2.7) * 0.16 +
      Math.cos(z * 4.3 - x * 2.1) * 0.12 +
      Math.sin((x + y + z) * 6.5) * 0.05;
    const ny = y < 0 ? y * 0.78 : y;
    rPos.setXYZ(i, x * (1 + n), ny * (1 + n), z * (1 + n));

    // Bake grounded Contact AO & mossy earth transition into boulder bottom vertices
    const hNorm = THREE.MathUtils.clamp((ny + 0.85) / 1.75, 0, 1);
    const baseAO = 0.38 + 0.62 * Math.pow(hNorm, 0.72);
    const mossHint = hNorm < 0.45 ? 0.12 : 0.0;
    rCols[i * 3] = baseAO * (1.0 - mossHint * 0.4);
    rCols[i * 3 + 1] = baseAO * (1.0 + mossHint * 0.35);
    rCols[i * 3 + 2] = baseAO * (1.0 - mossHint * 0.5);
  }
  rockGeo.setAttribute('color', new THREE.BufferAttribute(rCols, 3));
  rockGeo.computeVertexNormals();

  const boulderUniforms = {
    uWetness: uniforms.uWetness,
    uSnowLineDrop: uniforms.uSnowLineDrop,
    uFogColor: uniforms.uFogColor,
    uFogDensity: uniforms.uFogDensity,
  };

  const boulderMat = new THREE.MeshStandardMaterial({
    color: 0x676b6e,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
  });

  boulderMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, boulderUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBWorldPos;\nvarying vec3 vBWorldN;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 bwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          bwp = instanceMatrix * bwp;
          vBWorldN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vBWorldN = normalize(mat3(modelMatrix) * objectNormal);
        #endif
        vBWorldPos = (modelMatrix * bwp).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWetness;
        uniform float uSnowLineDrop;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vBWorldPos;
        varying vec3 vBWorldN;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float bWet = clamp(max(1.0 - smoothstep(-0.2, 0.85, vBWorldPos.y), uWetness), 0.0, 1.0);
        diffuseColor.rgb *= mix(1.0, 0.56, bWet);
        // Dust snow on upward-facing boulder tops during snow weather or high elevation
        float bSnow = smoothstep(0.55, 0.85, normalize(vBWorldN).y) * clamp((vBWorldPos.y - (26.0 - uSnowLineDrop * 1.15)) / 10.0, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.98), bSnow * 0.88);
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rbWet = clamp(max(1.0 - smoothstep(-0.2, 0.85, vBWorldPos.y), uWetness), 0.0, 1.0);
        roughnessFactor = mix(0.86, 0.25, rbWet);
        `
      )
      .replace(
        '#include <dithering_fragment>',
        `
        float bDist = length(cameraPosition - vBWorldPos);
        float bFog = clamp(1.0 - exp(-pow(max(0.0, bDist * uFogDensity), 1.38)), 0.0, 0.94);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, bFog);
        #include <dithering_fragment>
        `
      );
  };

  const boulderCount = boulders.length / 10;
  const boulderMesh = new THREE.InstancedMesh(rockGeo, boulderMat, boulderCount);
  boulderMesh.castShadow = true;
  boulderMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  for (let i = 0; i < boulderCount; i++) {
    const o = i * 10;
    dummy.position.set(boulders[o], boulders[o + 1], boulders[o + 2]);
    dummy.scale.set(boulders[o + 3], boulders[o + 4], boulders[o + 5]);
    dummy.rotation.set(boulders[o + 6], boulders[o + 7], boulders[o + 8]);
    dummy.updateMatrix();
    boulderMesh.setMatrixAt(i, dummy.matrix);
    const s = 0.72 + boulders[o + 9] * 0.42;
    cTmp.setRGB(s * 0.96, s * 0.98, s * 1.01);
    boulderMesh.setColorAt(i, cTmp);
  }
  boulderMesh.instanceMatrix.needsUpdate = true;
  if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
  scene.add(boulderMesh);

  function update(elapsed, skyState, weatherState, lightningState, seasonState = null) {
    uniforms.uSunDir.value.copy(skyState.sunDir);
    uniforms.uSunColor.value.copy(skyState.sunColor);
    uniforms.uSkyColor.value.copy(skyState.horizonColor);
    uniforms.uFogColor.value.copy(skyState.fogColor);
    uniforms.uFogDensity.value = 0.0021 * weatherState.fogMult;
    uniforms.uTime.value = elapsed;
    uniforms.uWindSpeed.value = weatherState.effectiveWind;
    uniforms.uCloudCover.value = weatherState.cloudCover;
    uniforms.uCloudDarkness.value = weatherState.cloudDarkness;
    uniforms.uWetness.value = weatherState.wetness;
    const seasonSnow = seasonState ? seasonState.snowLineDrop : 0.0;
    uniforms.uSnowLineDrop.value = Math.min(30.5, weatherState.snowLineDrop + seasonSnow);
    uniforms.uSeasonAutumn.value = seasonState ? seasonState.autumn : 0.0;
    uniforms.uSeasonWinter.value = seasonState ? seasonState.winter : 0.0;
    uniforms.uNightFactor.value = skyState.nightFactor;
    uniforms.uLightningFlash.value = lightningState.flash;
  }

  function setQualityTier(tierCfg) {
    uniforms.uShadowSteps.value = tierCfg.hmShadowSteps;
  }

  return {
    terrainMesh,
    setQualityTier,
    boulderMesh,
    terrainDataTexture,
    getHeight,
    getSlope,
    update,
  };
}
