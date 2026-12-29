import * as THREE from 'three';

function mergeGeometries(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = new Float32Array(totalVerts * 3);
  const idx = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    const c = g.attributes.color;
    pos.set(p.array, vOff * 3);
    norm.set(n.array, vOff * 3);
    uv.set(u.array, vOff * 2);
    if (c) {
      col.set(c.array, vOff * 3);
    } else {
      col.fill(1.0, vOff * 3, (vOff + p.count) * 3);
    }
    if (g.index) {
      for (let k = 0; k < g.index.count; k++) idx[iOff++] = g.index.array[k] + vOff;
    } else {
      for (let k = 0; k < p.count; k++) idx[iOff++] = vOff + k;
    }
    vOff += p.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

// Build realistic drooping conifer canopy from crossed alpha bough cards
function buildSpruceCanopyGeo() {
  const parts = [];
  const tiers = [
    { y: 2.2, r: 2.45, h: 2.1, count: 6, droop: 0.42 },
    { y: 3.9, r: 2.05, h: 1.9, count: 6, droop: 0.38 },
    { y: 5.5, r: 1.65, h: 1.75, count: 5, droop: 0.34 },
    { y: 7.0, r: 1.25, h: 1.55, count: 5, droop: 0.28 },
    { y: 8.3, r: 0.85, h: 1.35, count: 4, droop: 0.22 },
    { y: 9.4, r: 0.48, h: 1.15, count: 3, droop: 0.16 },
  ];
  for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
    const tier = tiers[tIdx];
    const shadeBase = 0.55 + (tIdx / (tiers.length - 1)) * 0.45;
    for (let k = 0; k < tier.count; k++) {
      const ang = (k / tier.count) * Math.PI * 2 + tIdx * 0.55;
      const g = new THREE.PlaneGeometry(tier.r * 1.45, tier.h * 1.45, 1, 2);
      const pos = g.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const normY = (y / (tier.h * 0.725) + 1) * 0.5;
        // Slight outward flare at bottom for natural spruce droop
        pos.setZ(i, (1 - normY) * 0.38);
        const vShade = shadeBase * (0.72 + normY * 0.34);
        cols[i * 3] = vShade;
        cols[i * 3 + 1] = vShade;
        cols[i * 3 + 2] = vShade;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.translate(0, tier.h * 0.35, tier.r * 0.32);
      g.rotateX(tier.droop);
      g.rotateY(ang);
      g.translate(0, tier.y, 0);
      g.computeVertexNormals();
      parts.push(g);
    }
  }
  return mergeGeometries(parts);
}

// Build trunk with root flare & baked bottom Contact AO darkening
function buildTrunkGeo() {
  const g = new THREE.CylinderGeometry(0.11, 0.42, 8.6, 7, 5);
  g.translate(0, 4.1, 0);
  const pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 1.1) {
      // Natural flared roots grounding trunk into soil
      const flare = 1.0 + Math.pow(1.0 - Math.max(0, y) / 1.1, 2.0) * 0.55;
      pos.setX(i, pos.getX(i) * flare);
      pos.setZ(i, pos.getZ(i) * flare);
    }
    const ao = 0.28 + 0.72 * THREE.MathUtils.clamp(y / 2.2, 0, 1);
    cols[i * 3] = ao;
    cols[i * 3 + 1] = ao;
    cols[i * 3 + 2] = ao;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}

// Distant Cross-Card Spruce Impostor with bottom Contact AO
function buildImpostorGeo() {
  const parts = [];
  for (let k = 0; k < 2; k++) {
    const g = new THREE.PlaneGeometry(5.6, 11.2, 1, 2);
    g.translate(0, 5.45, 0);
    g.rotateY((k * Math.PI) / 2);
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const yNorm = THREE.MathUtils.clamp(pos.getY(i) / 11.0, 0, 1);
      const ao = 0.42 + 0.58 * Math.pow(yNorm, 0.55);
      cols[i * 3] = ao;
      cols[i * 3 + 1] = ao;
      cols[i * 3 + 2] = ao;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  }
  return mergeGeometries(parts);
}

// Crossed alpine grass tuft
function buildGrassGeo() {
  const parts = [];
  for (let k = 0; k < 2; k++) {
    const g = new THREE.PlaneGeometry(0.92, 0.72, 1, 2);
    g.translate(0, 0.35, 0);
    g.rotateY((k * Math.PI) / 2 + 0.3);
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const yNorm = THREE.MathUtils.clamp(pos.getY(i) / 0.72, 0, 1);
      const ao = 0.45 + 0.55 * yNorm;
      cols[i * 3] = ao;
      cols[i * 3 + 1] = ao;
      cols[i * 3 + 2] = ao;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  }
  return mergeGeometries(parts);
}

export function createFoliageSystem(scene, payload, textures) {
  const { nearTrees, farTrees, grass } = payload;

  const sharedUniforms = {
    uTime: { value: 0 },
    uWindSpeed: { value: 0.45 },
    uSnowLineDrop: { value: 0.0 },
    uFogColor: { value: new THREE.Color(0.60, 0.70, 0.78) },
    uFogDensity: { value: 0.0021 },
    uSeasonAutumn: { value: 0.0 },
    uSeasonWinter: { value: 0.0 },
  };

  function injectFoliageShader(mat, { swayScale = 0.25, snowTint = true, foliageKind = 'tree' } = {}) {
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, sharedUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform float uWindSpeed;\nvarying vec3 vFWorldPos;\nvarying float vLocalY;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vLocalY = position.y;
          #ifdef USE_INSTANCING
            vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float phase = instPos.x * 0.27 + instPos.z * 0.31;
          #else
            float phase = 0.0;
          #endif
          float hFactor = max(0.0, position.y) * ${swayScale.toFixed(4)};
          float gust = sin(uTime * (1.35 + uWindSpeed * 1.9) + phase) * 0.65 + sin(uTime * 2.8 + phase * 1.9) * 0.35;
          transformed.x += gust * hFactor * (0.28 + uWindSpeed * 0.95);
          transformed.z += cos(uTime * 1.1 + phase) * hFactor * (0.18 + uWindSpeed * 0.55);`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 fwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            fwp = instanceMatrix * fwp;
          #endif
          vFWorldPos = (modelMatrix * fwp).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uSnowLineDrop;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uSeasonAutumn;
          uniform float uSeasonWinter;
          varying vec3 vFWorldPos;
          varying float vLocalY;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          ${foliageKind === 'tree' ? `
          // Autumn: subalpine larch trees turn golden-amber while Norway spruce stays deep evergreen
          float larchHash = fract(sin(dot(floor(vFWorldPos.xz * 0.16), vec2(127.1, 311.7))) * 43758.5453);
          float larchMask = smoothstep(0.54, 0.74, larchHash) * uSeasonAutumn;
          vec3 larchGold = mix(vec3(0.68, 0.44, 0.14), vec3(0.84, 0.58, 0.19), clamp(vLocalY / 10.0, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, larchGold, larchMask * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.95, 0.80), uSeasonAutumn * (1.0 - larchMask) * 0.35);
          ` : foliageKind === 'grass' ? `
          // Autumn golden sedge & Winter frost-bleached grass
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.39, 0.17), uSeasonAutumn * 0.78);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.86), uSeasonWinter * 0.76);
          ` : ''}
          ${snowTint ? `
          float canopySnow = smoothstep(2.5 - uSeasonWinter * 1.4, 9.5 - uSeasonWinter * 3.0, vLocalY)
                           * clamp((vFWorldPos.y - (22.0 - uSnowLineDrop * 1.35)) / 10.0, 0.0, 1.0);
          canopySnow = clamp(max(canopySnow, uSeasonWinter * smoothstep(2.2, 7.5, vLocalY) * 0.72), 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 0.97), canopySnow * 0.82);
          ` : ''}`
        )
        .replace(
          '#include <dithering_fragment>',
          `
          float fDist = length(cameraPosition - vFWorldPos);
          float fFog = clamp(1.0 - exp(-pow(max(0.0, fDist * uFogDensity), 1.38)), 0.0, 0.94);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, fFog);
          #include <dithering_fragment>`
        );
    };
  }

  // 1. Near/Mid LOD Trunks + Multi-Tiered Boughs
  const nearCount = nearTrees.length / 6;
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.barkTex,
    vertexColors: true,
    roughness: 0.94,
  });
  injectFoliageShader(trunkMat, { swayScale: 0.015, snowTint: false, foliageKind: 'trunk' });

  const boughMat = new THREE.MeshStandardMaterial({
    map: textures.spruceBoughTex,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.88,
  });
  injectFoliageShader(boughMat, { swayScale: 0.032, snowTint: true, foliageKind: 'tree' });

  const trunkMesh = new THREE.InstancedMesh(buildTrunkGeo(), trunkMat, nearCount);
  const boughMesh = new THREE.InstancedMesh(buildSpruceCanopyGeo(), boughMat, nearCount);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  boughMesh.castShadow = true;
  boughMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  for (let i = 0; i < nearCount; i++) {
    const o = i * 6;
    dummy.position.set(nearTrees[o], nearTrees[o + 1], nearTrees[o + 2]);
    const sc = nearTrees[o + 3];
    dummy.scale.set(sc, sc * (0.94 + nearTrees[o + 5] * 0.16), sc);
    dummy.rotation.set(0, nearTrees[o + 4], 0);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);
    boughMesh.setMatrixAt(i, dummy.matrix);
    const t = nearTrees[o + 5];
    cTmp.setRGB(0.84 + t * 0.24, 0.88 + t * 0.22, 0.82 + t * 0.18);
    boughMesh.setColorAt(i, cTmp);
  }
  trunkMesh.instanceMatrix.needsUpdate = true;
  boughMesh.instanceMatrix.needsUpdate = true;
  if (boughMesh.instanceColor) boughMesh.instanceColor.needsUpdate = true;
  scene.add(trunkMesh, boughMesh);

  // 2. Far LOD Cross-Card Spruce Forest (~1900 trees filling alpine ridges)
  const farCount = farTrees.length / 6;
  const farMat = new THREE.MeshStandardMaterial({
    map: textures.spruceImpostorTex,
    alphaTest: 0.40,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.92,
  });
  injectFoliageShader(farMat, { swayScale: 0.022, snowTint: true, foliageKind: 'tree' });

  const farMesh = new THREE.InstancedMesh(buildImpostorGeo(), farMat, farCount);
  farMesh.receiveShadow = true;
  for (let i = 0; i < farCount; i++) {
    const o = i * 6;
    dummy.position.set(farTrees[o], farTrees[o + 1], farTrees[o + 2]);
    const sc = farTrees[o + 3];
    dummy.scale.set(sc, sc * (0.92 + farTrees[o + 5] * 0.22), sc);
    dummy.rotation.set(0, farTrees[o + 4], 0);
    dummy.updateMatrix();
    farMesh.setMatrixAt(i, dummy.matrix);
    const t = farTrees[o + 5];
    cTmp.setRGB(0.76 + t * 0.28, 0.82 + t * 0.24, 0.78 + t * 0.20);
    farMesh.setColorAt(i, cTmp);
  }
  farMesh.instanceMatrix.needsUpdate = true;
  if (farMesh.instanceColor) farMesh.instanceColor.needsUpdate = true;
  scene.add(farMesh);

  // 3. Alpine Grass Tufts (~6400)
  const grassCount = grass.length / 6;
  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.grassTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.92,
  });
  injectFoliageShader(grassMat, { swayScale: 0.38, snowTint: false, foliageKind: 'grass' });

  const grassMesh = new THREE.InstancedMesh(buildGrassGeo(), grassMat, grassCount);
  grassMesh.receiveShadow = true;
  for (let i = 0; i < grassCount; i++) {
    const o = i * 6;
    dummy.position.set(grass[o], grass[o + 1], grass[o + 2]);
    const sc = grass[o + 3];
    dummy.scale.set(sc, sc * (0.8 + grass[o + 5] * 0.5), sc);
    dummy.rotation.set(0, grass[o + 4], 0);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    const dry = grass[o + 5];
    cTmp.setRGB(0.78 + dry * 0.34, 0.86 + dry * 0.16, 0.65 + dry * 0.15);
    grassMesh.setColorAt(i, cTmp);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  scene.add(grassMesh);

  // 4. Six Soaring Alpine Eagles (GPU wing-flapping silhouette birds)
  const eagleGeo = new THREE.BufferGeometry();
  const eagleVerts = new Float32Array([
    // Left wing
    0, 0, 0.35,  -1.45, 0.08, -0.1,  0, 0, -0.32,
    // Right wing
    0, 0, 0.35,   0, 0, -0.32,  1.45, 0.08, -0.1,
    // Tail fan
    0, 0, -0.25, -0.28, 0.0, -0.78, 0.28, 0.0, -0.78,
  ]);
  eagleGeo.setAttribute('position', new THREE.BufferAttribute(eagleVerts, 3));
  eagleGeo.computeVertexNormals();

  const eagleUniforms = { uTime: { value: 0 } };
  const eagleMat = new THREE.ShaderMaterial({
    uniforms: eagleUniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      void main() {
        vec3 p = position;
        float wing = abs(p.x);
        // Slow majestic thermals + occasional flap
        float flap = sin(uTime * 3.2) * 0.22 + sin(uTime * 0.9) * 0.12;
        p.y += wing * flap;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      void main() {
        gl_FragColor = vec4(0.08, 0.07, 0.06, 1.0);
      }
    `,
  });

  const eagles = [];
  let eagleVis = 1.0;
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(eagleGeo, eagleMat);
    const baseScale = 0.85 + (i % 3) * 0.25;
    m.scale.setScalar(baseScale);
    scene.add(m);
    eagles.push({
      mesh: m,
      baseScale,
      radius: 36 + i * 16,
      height: 44 + i * 9,
      speed: 0.085 + (i % 3) * 0.022,
      phase: i * 1.15,
      cx: (i % 2 === 0 ? -15 : 22),
      cz: -22 - i * 8,
    });
  }

  // 5. Golden-Hour Floating Dust Motes
  const DUST_COUNT = 260;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST_COUNT * 3);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 44;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 14;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color(1.0, 0.86, 0.62) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCamPos;
      varying float vFade;
      void main() {
        vec3 box = vec3(44.0, 14.0, 44.0);
        vec3 p = position;
        p.x += sin(uTime * 0.35 + position.y) * 1.4;
        p.y += cos(uTime * 0.28 + position.x) * 0.7;
        p = mod(p - uCamPos + box * 0.5, box) - box * 0.5 + uCamPos;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float dist = length(mv.xyz);
        vFade = smoothstep(2.0, 6.0, dist) * (1.0 - smoothstep(14.0, 22.0, dist));
        gl_PointSize = clamp(24.0 / max(1.0, dist), 1.5, 4.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d) * vFade * uOpacity;
        if (a < 0.005) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const dustMesh = new THREE.Points(dustGeo, dustMat);
  dustMesh.frustumCulled = false;
  scene.add(dustMesh);


  // 6. Four Swimming Alpine Waterfowl / Loons gliding across the glacier lake (1 InstancedMesh = 1 Draw Call)
  const duckParts = [];
  const dBody = new THREE.SphereGeometry(0.28, 9, 7);
  dBody.scale(0.82, 0.62, 1.48);
  dBody.translate(0, 0.12, 0);
  duckParts.push(dBody);
  const dNeck = new THREE.CylinderGeometry(0.055, 0.085, 0.28, 7);
  dNeck.rotateX(0.32);
  dNeck.translate(0, 0.30, -0.28);
  duckParts.push(dNeck);
  const dHead = new THREE.SphereGeometry(0.10, 8, 6);
  dHead.scale(0.85, 0.9, 1.15);
  dHead.translate(0, 0.44, -0.34);
  duckParts.push(dHead);
  const dBeak = new THREE.ConeGeometry(0.036, 0.14, 5);
  dBeak.rotateX(-Math.PI / 2);
  dBeak.translate(0, 0.42, -0.48);
  duckParts.push(dBeak);
  const dTail = new THREE.ConeGeometry(0.11, 0.24, 5);
  dTail.rotateX(Math.PI * 0.42);
  dTail.translate(0, 0.18, 0.42);
  duckParts.push(dTail);

  const duckGeo = mergeGeometries(duckParts);
  const duckMat = new THREE.MeshStandardMaterial({
    color: 0x3b4440,
    roughness: 0.72,
    metalness: 0.06,
  });
  const WATERFOWL_COUNT = 4;
  const waterfowlMesh = new THREE.InstancedMesh(duckGeo, duckMat, WATERFOWL_COUNT);
  waterfowlMesh.castShadow = true;
  const waterfowlData = [
    { cx: -14, cz: -10, rx: 14, rz: 10, speed: 0.095, phase: 0.2, timer: 0.4 },
    { cx: -11, cz: -8, rx: 13.5, rz: 9.5, speed: 0.095, phase: 0.52, timer: 0.9 },
    { cx: 18, cz: -14, rx: 11, rz: 14, speed: -0.082, phase: 2.1, timer: 0.6 },
    { cx: 6, cz: 10, rx: 15, rz: 9, speed: 0.078, phase: 4.0, timer: 1.1 },
  ];
  const duckDummy = new THREE.Object3D();
  scene.add(waterfowlMesh);

  // 7. Restrained Warm-Night Alpine Meadow Fireflies (active on clear summer/autumn nights)
  const FIREFLY_COUNT = 180;
  const ffGeo = new THREE.BufferGeometry();
  const ffPos = new Float32Array(FIREFLY_COUNT * 3);
  const ffSeed = new Float32Array(FIREFLY_COUNT);
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    const ang = (i / FIREFLY_COUNT) * Math.PI * 2 + Math.sin(i * 11.3) * 0.5;
    const rad = 52 + ((i * 37.3) % 38);
    ffPos[i * 3] = Math.cos(ang) * rad;
    ffPos[i * 3 + 1] = 1.6 + ((i * 5.7) % 4.5);
    ffPos[i * 3 + 2] = Math.sin(ang) * rad;
    ffSeed[i] = (i * 0.6180339) % 1.0;
  }
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute('aSeed', new THREE.BufferAttribute(ffSeed, 1));
  const ffMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      varying float vPulse;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.55 + aSeed * 31.0) * 2.2;
        p.y += sin(uTime * 0.85 + aSeed * 19.0) * 0.65;
        p.z += cos(uTime * 0.48 + aSeed * 27.0) * 2.2;
        float wave = sin(uTime * (1.4 + aSeed * 1.3) + aSeed * 40.0);
        vPulse = pow(max(0.0, wave), 3.0);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float dist = length(mv.xyz);
        gl_PointSize = clamp((38.0 / max(2.0, dist)) * (0.65 + vPulse * 0.6), 1.5, 6.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uOpacity;
      varying float vPulse;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d) * vPulse * uOpacity;
        if (a < 0.006) discard;
        gl_FragColor = vec4(1.0, 0.88, 0.42, a);
      }
    `,
  });
  const fireflyMesh = new THREE.Points(ffGeo, ffMat);
  fireflyMesh.frustumCulled = false;
  scene.add(fireflyMesh);

  function update(dt, elapsed, cameraPos, skyState, weatherState, seasonState = null, waterSystem = null) {
    sharedUniforms.uTime.value = elapsed;
    sharedUniforms.uWindSpeed.value = weatherState.effectiveWind;
    const seasonSnow = seasonState ? seasonState.snowLineDrop : 0.0;
    sharedUniforms.uSnowLineDrop.value = Math.min(30.5, weatherState.snowLineDrop + seasonSnow);
    sharedUniforms.uSeasonAutumn.value = seasonState ? seasonState.autumn : 0.0;
    sharedUniforms.uSeasonWinter.value = seasonState ? seasonState.winter : 0.0;
    sharedUniforms.uFogColor.value.copy(skyState.fogColor);
    sharedUniforms.uFogDensity.value = 0.0021 * weatherState.fogMult;

    // Eagles soar in daylight thermals and roost during dark night or severe storms
    const eagleTarget = (skyState.dayFactor > 0.08 && weatherState.stormEnergy < 0.62 && weatherState.snowIntensity < 0.88) ? 1.0 : 0.0;
    eagleVis += (eagleTarget - eagleVis) * Math.min(1.0, Math.max(0.005, dt) * 1.4);
    const showEagles = eagleVis > 0.02;
    eagleUniforms.uTime.value = elapsed;
    for (const e of eagles) {
      e.mesh.visible = showEagles;
      if (!showEagles) continue;
      const a = elapsed * e.speed + e.phase;
      const nx = e.cx + Math.cos(a) * e.radius;
      const nz = e.cz + Math.sin(a) * e.radius;
      const ny = e.height + Math.sin(a * 2.0) * 3.5;
      e.mesh.position.set(nx, ny, nz);
      e.mesh.rotation.y = -a;
      e.mesh.rotation.z = 0.22; // banking into the turn
      e.mesh.scale.setScalar(e.baseScale * (0.35 + 0.65 * eagleVis));
    }

    // Dust motes shimmer during golden hour / clear sunlight
    const dustVis = skyState.twilight * (1.0 - weatherState.rainIntensity) * (1.0 - weatherState.cloudDarkness * 0.7);
    dustMesh.visible = dustVis > 0.02;
    if (dustMesh.visible) {
      dustMat.uniforms.uTime.value = elapsed;
      dustMat.uniforms.uCamPos.value.copy(cameraPos);
      dustMat.uniforms.uColor.value.copy(skyState.sunColor);
      dustMat.uniforms.uOpacity.value = dustVis * 0.42;
    }

    // Update swimming alpine waterfowl & emit gentle wake ripples
    for (let i = 0; i < WATERFOWL_COUNT; i++) {
      const d = waterfowlData[i];
      const a = elapsed * d.speed + d.phase;
      const x = d.cx + Math.cos(a) * d.rx;
      const z = d.cz + Math.sin(a) * d.rz;
      const vx = -Math.sin(a) * d.rx * d.speed;
      const vz = Math.cos(a) * d.rz * d.speed;
      const yaw = Math.atan2(-vx, -vz);
      const bob = Math.sin(elapsed * 2.2 + i * 1.7) * 0.025;
      duckDummy.position.set(x, bob, z);
      duckDummy.rotation.set(0, yaw, Math.sin(elapsed * 1.8 + i) * 0.04);
      duckDummy.scale.setScalar(1.0);
      duckDummy.updateMatrix();
      waterfowlMesh.setMatrixAt(i, duckDummy.matrix);

      if (waterSystem && dt > 0) {
        d.timer -= dt;
        if (d.timer <= 0) {
          d.timer = 1.35 + (i % 2) * 0.35;
          waterSystem.addRipple(x, z, 0.24, elapsed);
        }
      }
    }
    waterfowlMesh.instanceMatrix.needsUpdate = true;

    // Warm-night fireflies along shoreline meadows (fade out in winter & rain)
    const winterAmt = seasonState ? seasonState.winter : 0.0;
    const ffOp = skyState.nightFactor * (1.0 - winterAmt * 0.95) * (1.0 - weatherState.rainIntensity) * (1.0 - weatherState.snowIntensity);
    fireflyMesh.visible = ffOp > 0.04;
    if (fireflyMesh.visible) {
      ffMat.uniforms.uTime.value = elapsed;
      ffMat.uniforms.uOpacity.value = ffOp * 0.85;
    }
  }

  function getEaglePosition(index, outVec) {
    const e = eagles[((index % eagles.length) + eagles.length) % eagles.length];
    outVec.copy(e.mesh.position);
    return outVec;
  }

  return {
    trunkMesh,
    boughMesh,
    farMesh,
    grassMesh,
    dustMesh,
    fireflyMesh,
    treeCount: nearCount + farCount,
    eagleCount: eagles.length,
    getEaglePosition,
    update,
  };
}
