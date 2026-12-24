import * as THREE from 'three';
import { PIER, CAIRN_SPOTS, WORLD } from '../config.js';

function applyBottomAO(geo, yMin, yMax, minAO = 0.35) {
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - yMin) / Math.max(0.001, yMax - yMin), 0, 1);
    const ao = minAO + (1.0 - minAO) * Math.pow(t, 0.7);
    cols[i * 3] = ao;
    cols[i * 3 + 1] = ao;
    cols[i * 3 + 2] = ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
}

function mergeBatch(geos) {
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
    if (u) uv.set(u.array, vOff * 2);
    if (c) col.set(c.array, vOff * 3);
    else col.fill(1.0, vOff * 3, (vOff + p.count) * 3);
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

export function createLandmarksSystem(scene, payload, textures, getHeight) {
  const group = new THREE.Group();
  scene.add(group);

  const sharedUniforms = {
    uWetness: { value: 0.0 },
    uFogColor: { value: new THREE.Color(0.60, 0.70, 0.78) },
    uFogDensity: { value: 0.0021 },
  };

  function enhancePropMaterial(mat) {
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, sharedUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vPWorldPos;`)
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vPWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWetness;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec3 vPWorldPos;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float pWet = clamp(max(1.0 - smoothstep(-0.1, 0.65, vPWorldPos.y), uWetness), 0.0, 1.0);
          diffuseColor.rgb *= mix(1.0, 0.62, pWet);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float rpWet = clamp(max(1.0 - smoothstep(-0.1, 0.65, vPWorldPos.y), uWetness), 0.0, 1.0);
          roughnessFactor = mix(roughnessFactor, 0.30, rpWet);`
        )
        .replace(
          '#include <dithering_fragment>',
          `
          float pDist = length(cameraPosition - vPWorldPos);
          float pFog = clamp(1.0 - exp(-pow(max(0.0, pDist * uFogDensity), 1.38)), 0.0, 0.94);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, pFog);
          #include <dithering_fragment>`
        );
    };
  }

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodTex,
    roughness: 0.88,
    metalness: 0.02,
    color: 0xbcb3a7,
    vertexColors: true,
  });
  enhancePropMaterial(woodMat);

  const postMat = new THREE.MeshStandardMaterial({
    map: textures.barkTex,
    roughness: 0.92,
    metalness: 0.02,
    color: 0x7b7166,
    vertexColors: true,
  });
  enhancePropMaterial(postMat);

  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8b7e6a, roughness: 0.95 });
  enhancePropMaterial(ropeMat);

  const cairnMat = new THREE.MeshStandardMaterial({
    color: 0x73777b,
    roughness: 0.88,
    vertexColors: true,
  });
  enhancePropMaterial(cairnMat);

  const logMat = new THREE.MeshStandardMaterial({
    map: textures.barkTex,
    roughness: 0.94,
    color: 0x776e62,
    vertexColors: true,
  });
  enhancePropMaterial(logMat);

  const halfW = PIER.width * 0.5;
  const pierLen = PIER.zStart - PIER.zEnd;
  const shoreH = getHeight(PIER.x, PIER.rampEndZ);
  const deckGeos = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3(1, 1, 1);

  for (const sx of [-halfW + 0.28, 0, halfW - 0.28]) {
    const g = new THREE.BoxGeometry(0.16, 0.22, pierLen + 0.4);
    applyBottomAO(g, -0.11, 0.11, 0.55);
    g.translate(PIER.x + sx, PIER.deckY - 0.14, (PIER.zStart + PIER.zEnd) * 0.5);
    deckGeos.push(g);
  }

  const plankCount = 46;
  const plankStep = pierLen / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const pz = PIER.zStart - (i + 0.5) * plankStep;
    const g = new THREE.BoxGeometry(PIER.width, 0.075, plankStep * 0.84);
    const shade = 0.88 + Math.sin(i * 19.3) * 0.10;
    const cols = new Float32Array(g.attributes.position.count * 3);
    cols.fill(shade);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    euler.set(0, Math.cos(i * 7.3) * 0.008, 0);
    quat.setFromEuler(euler);
    posV.set(PIER.x + Math.sin(i * 5.1) * 0.025, PIER.deckY - 0.035 + Math.sin(i * 11.7) * 0.008, pz);
    mat4.compose(posV, quat, scaleV);
    g.applyMatrix4(mat4);
    deckGeos.push(g);
  }

  const rampLen = PIER.rampEndZ - PIER.zStart;
  const rampGeo = new THREE.BoxGeometry(PIER.width * 0.96, 0.09, rampLen + 0.25);
  euler.set(Math.atan2(shoreH - PIER.deckY, rampLen), 0, 0);
  quat.setFromEuler(euler);
  posV.set(PIER.x, (PIER.deckY + shoreH) * 0.5 - 0.02, (PIER.zStart + PIER.rampEndZ) * 0.5);
  mat4.compose(posV, quat, scaleV);
  rampGeo.applyMatrix4(mat4);
  deckGeos.push(rampGeo);

  const deckMesh = new THREE.Mesh(mergeBatch(deckGeos), woodMat);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  const postRows = [50.2, 46.8, 43.2, 39.6, 36.1];
  const postGeos = [];
  const ropePtsLeft = [];
  for (let r = 0; r < postRows.length; r++) {
    const pz = postRows[r];
    for (const side of [-1, 1]) {
      const px = PIER.x + side * (halfW - 0.16);
      const bedY = getHeight(px, pz);
      const isBollard = r === 0 || r === 2 || r === postRows.length - 1;
      const topY = isBollard ? PIER.deckY + 0.88 : PIER.deckY - 0.04;
      const bottomY = Math.min(bedY - 0.85, WORLD.WATER_LEVEL - 1.2);
      const h = topY - bottomY;
      const pGeo = new THREE.CylinderGeometry(0.105, 0.13, h, 8, 4);
      applyBottomAO(pGeo, -h * 0.5, h * 0.5, 0.30);
      euler.set(0, 0, Math.sin(r * 4.2 + side) * 0.022);
      quat.setFromEuler(euler);
      posV.set(px, (topY + bottomY) * 0.5, pz);
      mat4.compose(posV, quat, scaleV);
      pGeo.applyMatrix4(mat4);
      postGeos.push(pGeo);
      if (isBollard && side < 0) {
        ropePtsLeft.push(new THREE.Vector3(px, topY - 0.14, pz));
      }
    }
  }
  const postsMesh = new THREE.Mesh(mergeBatch(postGeos), postMat);
  postsMesh.castShadow = true;
  postsMesh.receiveShadow = true;
  group.add(postsMesh);

  const ropeGeos = [];
  for (let i = 0; i < ropePtsLeft.length - 1; i++) {
    const a = ropePtsLeft[i];
    const b = ropePtsLeft[i + 1];
    const mid = new THREE.Vector3((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 - 0.24, (a.z + b.z) * 0.5);
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    ropeGeos.push(new THREE.TubeGeometry(curve, 12, 0.024, 6, false));
  }
  const ropeMesh = new THREE.Mesh(mergeBatch(ropeGeos), ropeMat);
  ropeMesh.castShadow = true;
  group.add(ropeMesh);

  const cairnGeos = [];
  const stones = [
    { r: 0.48, h: 0.28, y: 0.14, dx: 0.0, dz: 0.0 },
    { r: 0.39, h: 0.24, y: 0.36, dx: 0.03, dz: -0.02 },
    { r: 0.30, h: 0.21, y: 0.55, dx: -0.02, dz: 0.03 },
    { r: 0.22, h: 0.17, y: 0.72, dx: 0.02, dz: 0.01 },
    { r: 0.14, h: 0.13, y: 0.85, dx: -0.01, dz: -0.01 },
  ];
  for (let c = 0; c < CAIRN_SPOTS.length; c++) {
    const [cx, cz] = CAIRN_SPOTS[c];
    const cy = getHeight(cx, cz) - 0.06;
    for (let s = 0; s < stones.length; s++) {
      const st = stones[s];
      const sg = new THREE.DodecahedronGeometry(st.r, 1);
      sg.scale(1.12, st.h / st.r, 0.94);
      applyBottomAO(sg, -st.h, st.h, s === 0 ? 0.30 : 0.52);
      euler.set(Math.sin(c + s) * 0.12, c * 1.3 + s * 0.9, Math.cos(c + s) * 0.1);
      quat.setFromEuler(euler);
      posV.set(cx + st.dx, cy + st.y, cz + st.dz);
      mat4.compose(posV, quat, scaleV);
      sg.applyMatrix4(mat4);
      sg.computeVertexNormals();
      cairnGeos.push(sg);
    }
  }
  const cairnMesh = new THREE.Mesh(mergeBatch(cairnGeos), cairnMat);
  cairnMesh.castShadow = true;
  cairnMesh.receiveShadow = true;
  group.add(cairnMesh);

  const { logs } = payload;
  const logGeos = [];
  for (let i = 0; i < logs.length; i += 7) {
    const x = logs[i];
    const y = logs[i + 1];
    const z = logs[i + 2];
    const len = logs[i + 3];
    const rad = logs[i + 4];
    const rotY = logs[i + 5];
    const tilt = logs[i + 6];

    const lg = new THREE.CylinderGeometry(rad * 0.72, rad * 1.18, len, 8, 5);
    lg.rotateZ(Math.PI / 2);
    const pos = lg.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const py = pos.getY(v);
      const t = THREE.MathUtils.clamp((py + rad) / (2 * rad), 0, 1);
      const ao = 0.28 + 0.72 * Math.pow(t, 0.8);
      const moss = t > 0.65 ? 0.16 : 0.0;
      cols[v * 3] = ao * (1.0 - moss * 0.4);
      cols[v * 3 + 1] = ao * (1.0 + moss * 0.55);
      cols[v * 3 + 2] = ao * (1.0 - moss * 0.5);
    }
    lg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    euler.set(0, -rotY, tilt, 'YXZ');
    quat.setFromEuler(euler);
    posV.set(x, y, z);
    mat4.compose(posV, quat, scaleV);
    lg.applyMatrix4(mat4);
    lg.computeVertexNormals();
    logGeos.push(lg);
  }
  if (logGeos.length > 0) {
    const logsMesh = new THREE.Mesh(mergeBatch(logGeos), logMat);
    logsMesh.castShadow = true;
    logsMesh.receiveShadow = true;
    group.add(logsMesh);
  }

  function getWalkableDeckHeight(x, z) {
    const margin = 0.18;
    if (Math.abs(x - PIER.x) > halfW - margin) return null;
    if (z >= PIER.zEnd + 0.15 && z <= PIER.zStart) return PIER.deckY;
    if (z > PIER.zStart && z <= PIER.rampEndZ) {
      const t = (z - PIER.zStart) / (PIER.rampEndZ - PIER.zStart);
      return THREE.MathUtils.lerp(PIER.deckY, shoreH, t);
    }
    return null;
  }

  function update(skyState, weatherState) {
    sharedUniforms.uWetness.value = weatherState.wetness;
    sharedUniforms.uFogColor.value.copy(skyState.fogColor);
    sharedUniforms.uFogDensity.value = 0.0021 * weatherState.fogMult;
  }

  return {
    group,
    getWalkableDeckHeight,
    update,
  };
}
