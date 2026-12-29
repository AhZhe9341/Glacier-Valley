import * as THREE from 'three';
import { PIER, CABIN, CAIRN_SPOTS, WORLD } from '../config.js';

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

// Procedural sculpted wooden alpine rowboat (ExtrudeGeometry hull shell, gunwales, thwarts & resting oars — 1 batched draw call)
function buildMooredRowboatGeo() {
  const parts = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3(1, 1, 1);

  // Outer hull planform shape (length 3.85m along X, beam 1.38m along Y) -> extruded vertically & tapered into graceful boat hull
  const makeHullProfile = (inset = 0) => {
    const L = 1.92 - inset * 1.35;
    const W = 0.69 - inset;
    const s = new THREE.Shape();
    s.moveTo(L, 0); // pointed bow (+X)
    s.bezierCurveTo(L * 0.56, W * 0.96, -L * 0.32, W * 1.05, -L * 0.92, W * 0.62);
    s.lineTo(-L, W * 0.50); // transom stern (-X)
    s.lineTo(-L, -W * 0.50);
    s.lineTo(-L * 0.92, -W * 0.62);
    s.bezierCurveTo(-L * 0.32, -W * 1.05, L * 0.56, -W * 0.96, L, 0);
    return s;
  };

  // Hollowed side-wall shell via ExtrudeGeometry with inner hole path
  const wallShape = makeHullProfile(0.0);
  const innerHole = new THREE.Path(makeHullProfile(0.085).getPoints(28));
  wallShape.holes.push(innerHole);

  const hullWallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: 0.54,
    steps: 4,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 24,
  });
  // Rotate so extrusion depth runs upward along +Y, bow points toward -Z (facing out to lake)
  hullWallGeo.rotateX(-Math.PI / 2);
  hullWallGeo.rotateY(Math.PI / 2);

  // Shape natural flare (narrower chine near keel, wider sheer at gunwale, subtle bow rise)
  const wp = hullWallGeo.attributes.position;
  const wCols = new Float32Array(wp.count * 3);
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i);
    const y = wp.getY(i);
    const z = wp.getZ(i);
    const yNorm = THREE.MathUtils.clamp(y / 0.54, 0, 1);
    const flare = 0.72 + 0.30 * Math.pow(yNorm, 0.72);
    // Subtle graceful sheer curve (bow & stern lift slightly)
    const sheer = Math.pow(Math.abs(z) / 1.92, 2.0) * 0.14 * yNorm;
    wp.setXYZ(i, x * flare, y + sheer - 0.14, z * (0.90 + 0.10 * yNorm));
    // Darker wet waterline near hull bottom
    const shade = 0.54 + 0.46 * yNorm;
    wCols[i * 3] = shade;
    wCols[i * 3 + 1] = shade;
    wCols[i * 3 + 2] = shade;
  }
  hullWallGeo.setAttribute('color', new THREE.BufferAttribute(wCols, 3));
  hullWallGeo.computeVertexNormals();
  parts.push(hullWallGeo);

  // Solid bottom hull floorboard slab (ExtrudeGeometry)
  const floorShape = makeHullProfile(0.075);
  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.075,
    bevelEnabled: false,
    curveSegments: 20,
  });
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.rotateY(Math.PI / 2);
  const fp = floorGeo.attributes.position;
  const fCols = new Float32Array(fp.count * 3);
  for (let i = 0; i < fp.count; i++) {
    fp.setXYZ(i, fp.getX(i) * 0.74, fp.getY(i) - 0.14, fp.getZ(i) * 0.90);
    fCols[i * 3] = 0.62;
    fCols[i * 3 + 1] = 0.60;
    fCols[i * 3 + 2] = 0.56;
  }
  floorGeo.setAttribute('color', new THREE.BufferAttribute(fCols, 3));
  floorGeo.computeVertexNormals();
  parts.push(floorGeo);

  // Cross-thwart bench seats (bow bench, mid rowing thwart, stern bench)
  const benches = [
    { z: -1.15, w: 0.78, d: 0.28, y: 0.24 },
    { z: -0.05, w: 1.18, d: 0.30, y: 0.22 },
    { z: 1.25, w: 0.94, d: 0.32, y: 0.24 },
  ];
  for (const b of benches) {
    const bg = new THREE.BoxGeometry(b.w, 0.055, b.d);
    applyBottomAO(bg, -0.03, 0.03, 0.68);
    bg.translate(0, b.y, b.z);
    parts.push(bg);
  }

  // Small brass-like oarlock sockets on both gunwales
  for (const side of [-1, 1]) {
    const lock = new THREE.CylinderGeometry(0.024, 0.028, 0.09, 6);
    applyBottomAO(lock, -0.045, 0.045, 0.65);
    lock.translate(side * 0.58, 0.43, -0.08);
    parts.push(lock);
  }

  return mergeBatch(parts);
}

// Single articulated wooden oar pivoted at gunwale oarlock (origin = oarlock socket, +X*side = outward blade)
function buildSingleOarGeo(side) {
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.024);
  bladeShape.quadraticCurveTo(0.32, -0.072, 0.58, -0.054);
  bladeShape.quadraticCurveTo(0.64, 0.0, 0.58, 0.054);
  bladeShape.quadraticCurveTo(0.32, 0.072, 0, 0.024);
  bladeShape.closePath();

  // Shaft spans inward -0.46m (grip) to outward +1.36m
  const shaft = new THREE.CylinderGeometry(0.020, 0.024, 1.82, 7);
  shaft.rotateZ(-Math.PI / 2);
  shaft.translate(side * 0.45, 0, 0);
  applyBottomAO(shaft, -0.025, 0.025, 0.76);

  const blade = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.018, bevelEnabled: false });
  blade.translate(0, 0, -0.009);
  if (side < 0) blade.rotateY(Math.PI);
  blade.translate(side * 1.28, 0, 0);
  applyBottomAO(blade, -0.06, 0.06, 0.78);

  const merged = mergeBatch([shaft, blade]);
  merged.computeVertexNormals();
  return merged;
}

// Sculpted Brass Hurricane Oil Lantern via LatheGeometry (metal body + bulging glass globe + inner flame)
function buildHurricaneLanternGeos() {
  // 1. Turned brass base, oil fount, upper gallery & vented rain hood
  const baseProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.115, 0.0),
    new THREE.Vector2(0.118, 0.022),
    new THREE.Vector2(0.095, 0.045),
    new THREE.Vector2(0.105, 0.085),
    new THREE.Vector2(0.082, 0.118),
    new THREE.Vector2(0.058, 0.132),
    new THREE.Vector2(0.064, 0.148),
  ];
  const baseGeo = new THREE.LatheGeometry(baseProfile, 16);
  applyBottomAO(baseGeo, 0.0, 0.15, 0.48);

  const capProfile = [
    new THREE.Vector2(0.062, 0.318),
    new THREE.Vector2(0.092, 0.332),
    new THREE.Vector2(0.112, 0.342),
    new THREE.Vector2(0.098, 0.362),
    new THREE.Vector2(0.058, 0.398),
    new THREE.Vector2(0.042, 0.432),
    new THREE.Vector2(0.022, 0.452),
    new THREE.Vector2(0.0, 0.458),
  ];
  const capGeo = new THREE.LatheGeometry(capProfile, 16);
  applyBottomAO(capGeo, 0.31, 0.46, 0.72);

  // Two slender side air-tubes framing the glass chimney + top carrying ring
  const metalParts = [baseGeo, capGeo];
  for (const side of [-1, 1]) {
    const tubeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.092, 0.088, 0),
      new THREE.Vector3(side * 0.122, 0.225, 0),
      new THREE.Vector3(side * 0.072, 0.355, 0),
    ]);
    const tube = new THREE.TubeGeometry(tubeCurve, 10, 0.0085, 6, false);
    applyBottomAO(tube, 0.08, 0.36, 0.65);
    metalParts.push(tube);
  }
  const ring = new THREE.TorusGeometry(0.028, 0.0055, 6, 12);
  ring.translate(0, 0.478, 0);
  applyBottomAO(ring, 0.44, 0.51, 0.85);
  metalParts.push(ring);

  const metalGeo = mergeBatch(metalParts);

  // 2. Bulging borosilicate hurricane glass globe (LatheGeometry)
  const glassProfile = [
    new THREE.Vector2(0.055, 0.145),
    new THREE.Vector2(0.076, 0.185),
    new THREE.Vector2(0.084, 0.235),
    new THREE.Vector2(0.074, 0.285),
    new THREE.Vector2(0.058, 0.322),
  ];
  const glassGeo = new THREE.LatheGeometry(glassProfile, 16);

  // 3. Teardrop oil wick flame (LatheGeometry)
  const flameProfile = [
    new THREE.Vector2(0.0, 0.168),
    new THREE.Vector2(0.017, 0.184),
    new THREE.Vector2(0.021, 0.208),
    new THREE.Vector2(0.012, 0.238),
    new THREE.Vector2(0.0, 0.262),
  ];
  const flameGeo = new THREE.LatheGeometry(flameProfile, 10);

  return { metalGeo, glassGeo, flameGeo };
}

// Sculpted Beveled Wooden Elevation Plaque (ExtrudeGeometry with normalized front-face UVs)
function buildSignPlaqueGeo(width = 1.48, height = 0.74, depth = 0.07) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = 0.06;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);

  // Normalize UVs cleanly onto [0, 1] so Canvas signboard lettering maps pixel-sharp onto both faces
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = THREE.MathUtils.clamp((pos.getX(i) + hw) / width, 0, 1);
    const v = THREE.MathUtils.clamp((pos.getY(i) + hh) / height, 0, 1);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}


// Batched Nordic Timber Refuge Cabin (stone plinth + chimney, interlocked log walls/porch, pitched snow roof, glowing windows)
function buildNordicCabinGeos() {
  const stoneParts = [];
  const logParts = [];
  const roofParts = [];
  const windowParts = [];

  // 1. Heavy stone plinth foundation (extends 2.3m below floor so cabin sits grounded on lakeshore slope) + Stone Chimney
  const plinth = new THREE.BoxGeometry(5.7, 2.35, 5.2);
  applyBottomAO(plinth, -1.175, 1.175, 0.28);
  plinth.translate(0, -1.15, 0.25);
  stoneParts.push(plinth);

  const chimney = new THREE.BoxGeometry(0.86, 5.1, 0.86);
  applyBottomAO(chimney, -2.55, 2.55, 0.45);
  chimney.translate(1.55, 2.75, -1.15);
  stoneParts.push(chimney);

  const chimneyCap = new THREE.BoxGeometry(1.06, 0.14, 1.06);
  applyBottomAO(chimneyCap, -0.07, 0.07, 0.65);
  chimneyCap.translate(1.55, 5.32, -1.15);
  stoneParts.push(chimneyCap);

  // 2. Interlocked timber walls (main cabin body + gable triangles via ExtrudeGeometry + porch deck, columns & steps)
  const wallBox = new THREE.BoxGeometry(5.1, 2.55, 4.1);
  applyBottomAO(wallBox, -1.275, 1.275, 0.48);
  wallBox.translate(0, 1.28, -0.35);
  logParts.push(wallBox);

  // Protruding corner log notches (authentic Nordic saddle-notch cabin corners)
  for (let row = 0; row < 6; row++) {
    const ly = 0.22 + row * 0.41;
    for (const sx of [-2.58, 2.58]) {
      for (const sz of [-2.35, 1.65]) {
        const endX = new THREE.CylinderGeometry(0.11, 0.11, 0.56, 7);
        endX.rotateZ(Math.PI / 2);
        applyBottomAO(endX, -0.11, 0.11, 0.55);
        endX.translate(sx + Math.sign(sx) * 0.12, ly, sz);
        logParts.push(endX);

        const endZ = new THREE.CylinderGeometry(0.11, 0.11, 0.56, 7);
        endZ.rotateX(Math.PI / 2);
        applyBottomAO(endZ, -0.11, 0.11, 0.55);
        endZ.translate(sx, ly, sz + Math.sign(sz) * 0.12);
        logParts.push(endZ);
      }
    }
  }

  // Front & back triangular timber gables (ExtrudeGeometry)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.55, 0);
  gableShape.lineTo(2.55, 0);
  gableShape.lineTo(0, 1.92);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 4.1, bevelEnabled: false });
  gableGeo.translate(0, 2.55, -2.40);
  applyBottomAO(gableGeo, 2.55, 4.47, 0.72);
  logParts.push(gableGeo);

  // Covered front porch deck + 2 front porch timber posts + entrance door + 3 steps toward lake (+Z)
  const porchDeck = new THREE.BoxGeometry(5.5, 0.18, 1.65);
  applyBottomAO(porchDeck, -0.09, 0.09, 0.55);
  porchDeck.translate(0, 0.02, 2.48);
  logParts.push(porchDeck);

  for (const px of [-2.35, 2.35]) {
    const col = new THREE.CylinderGeometry(0.10, 0.11, 2.48, 8);
    applyBottomAO(col, -1.24, 1.24, 0.42);
    col.translate(px, 1.32, 3.12);
    logParts.push(col);
  }
  const door = new THREE.BoxGeometry(0.96, 1.92, 0.12);
  applyBottomAO(door, -0.96, 0.96, 0.45);
  door.translate(-0.78, 1.02, 1.72);
  logParts.push(door);

  for (let s = 0; s < 3; s++) {
    const step = new THREE.BoxGeometry(1.75, 0.16, 0.42);
    applyBottomAO(step, -0.08, 0.08, 0.45);
    step.translate(-0.78, -0.22 - s * 0.28, 3.45 + s * 0.42);
    logParts.push(step);
  }

  // 3. Steep Nordic pitched gable roof overhang (ExtrudeGeometry) covering cabin & front porch
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-3.45, -0.34);
  roofShape.lineTo(0.0, 2.28);
  roofShape.lineTo(3.45, -0.34);
  roofShape.lineTo(3.26, -0.56);
  roofShape.lineTo(0.0, 1.92);
  roofShape.lineTo(-3.26, -0.56);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 6.45,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 1,
  });
  roofGeo.translate(0, 2.48, -2.92);
  applyBottomAO(roofGeo, 1.9, 4.8, 0.62);
  roofParts.push(roofGeo);

  // 4. Multi-pane glowing windows (front lake-facing window, west side window, east side window, upper gable attic pane)
  const frontWin = new THREE.PlaneGeometry(1.18, 1.02);
  frontWin.translate(1.02, 1.44, 1.74);
  windowParts.push(frontWin);

  const atticWin = new THREE.PlaneGeometry(0.76, 0.68);
  atticWin.translate(0.0, 3.30, 1.74);
  windowParts.push(atticWin);

  const eastWin = new THREE.PlaneGeometry(1.06, 0.94);
  eastWin.rotateY(Math.PI / 2);
  eastWin.translate(2.58, 1.44, -0.35);
  windowParts.push(eastWin);

  const westWin = new THREE.PlaneGeometry(1.06, 0.94);
  westWin.rotateY(-Math.PI / 2);
  westWin.translate(-2.58, 1.44, -0.35);
  windowParts.push(westWin);

  return {
    stoneGeo: mergeBatch(stoneParts),
    logGeo: mergeBatch(logParts),
    roofGeo: mergeBatch(roofParts),
    windowGeo: mergeBatch(windowParts),
  };
}

export function createLandmarksSystem(scene, payload, textures, getHeight) {
  const group = new THREE.Group();
  scene.add(group);

  const sharedUniforms = {
    uWetness: { value: 0.0 },
    uFogColor: { value: new THREE.Color(0.60, 0.70, 0.78) },
    uFogDensity: { value: 0.0021 },
    uSnowCover: { value: 0.0 },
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

  const boatMat = new THREE.MeshStandardMaterial({
    map: textures.boatWoodTex,
    roughness: 0.72,
    metalness: 0.04,
    color: 0xc8b8a4,
    vertexColors: true,
  });
  enhancePropMaterial(boatMat);

  const signMat = new THREE.MeshStandardMaterial({
    map: textures.signTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  enhancePropMaterial(signMat);

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb98d4b,
    roughness: 0.34,
    metalness: 0.82,
    vertexColors: true,
  });
  enhancePropMaterial(brassMat);

  // 1. Batched Pier Deck, Stringers & Shore Ramp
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

  // 2. Batched Pier Pilings, Bollards & Signpost Timber Frame
  const postRows = [50.2, 46.8, 43.2, 39.6, 36.1];
  const postGeos = [];
  const ropePtsLeft = [];
  const frontRightBollardPos = new THREE.Vector3(PIER.x + (halfW - 0.16), PIER.deckY + 0.88, 36.1);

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

  // Sculpted Alpine Wooden Elevation Signpost Frame (batched directly into postsMesh!)
  const signX = PIER.x - 2.25;
  const signZ = 51.35;
  const signGroundY = getHeight(signX, signZ);
  const signYaw = 0.24; // angled softly toward hikers approaching or departing pier

  for (const offset of [-0.58, 0.58]) {
    const postH = 2.45;
    const sp = new THREE.CylinderGeometry(0.068, 0.082, postH, 8, 3);
    applyBottomAO(sp, -postH * 0.5, postH * 0.5, 0.28);
    const rx = signX + Math.cos(signYaw) * offset;
    const rz = signZ - Math.sin(signYaw) * offset;
    sp.translate(rx, signGroundY + postH * 0.5 - 0.18, rz);
    postGeos.push(sp);
  }
  // Carved timber gable snow-cap eaves over signboard (ExtrudeGeometry)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.28, 0.0);
  roofShape.lineTo(0.0, 0.16);
  roofShape.lineTo(0.28, 0.0);
  roofShape.lineTo(0.24, -0.04);
  roofShape.lineTo(0.0, 0.09);
  roofShape.lineTo(-0.24, -0.04);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 1.72, bevelEnabled: false });
  roofGeo.translate(0, 0, -0.86);
  roofGeo.rotateY(Math.PI / 2 + signYaw);
  applyBottomAO(roofGeo, -0.05, 0.16, 0.58);
  roofGeo.translate(signX, signGroundY + 2.18, signZ);
  postGeos.push(roofGeo);

  const postsMesh = new THREE.Mesh(mergeBatch(postGeos), postMat);
  postsMesh.castShadow = true;
  postsMesh.receiveShadow = true;
  group.add(postsMesh);

  // Beveled Elevation Signboard Plaque (ExtrudeGeometry + Canvas PBR signTex)
  const signPlaqueMesh = new THREE.Mesh(buildSignPlaqueGeo(1.48, 0.74, 0.07), signMat);
  signPlaqueMesh.position.set(signX, signGroundY + 1.68, signZ);
  signPlaqueMesh.rotation.y = signYaw;
  signPlaqueMesh.castShadow = true;
  signPlaqueMesh.receiveShadow = true;
  group.add(signPlaqueMesh);

  // 3. Batched Pier Hemp Ropes + Slack Boat Mooring Line
  const boatPivotPos = new THREE.Vector3(PIER.x + 2.95, WORLD.WATER_LEVEL + 0.06, 38.4);
  const boatBaseYaw = -0.18;
  // Bow cleat world position (bow sits at local -Z = -1.82m)
  const bowCleatWorld = new THREE.Vector3(
    boatPivotPos.x - Math.sin(boatBaseYaw) * 1.80,
    WORLD.WATER_LEVEL + 0.44,
    boatPivotPos.z - Math.cos(boatBaseYaw) * 1.80
  );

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

  // Separate detachable mooring line (visible when boat is docked at pier, cast off when rowing)
  const bollardTie = new THREE.Vector3(frontRightBollardPos.x, frontRightBollardPos.y - 0.22, frontRightBollardPos.z);
  const moorMid = new THREE.Vector3(
    (bollardTie.x + bowCleatWorld.x) * 0.5 + 0.14,
    Math.min(bollardTie.y, bowCleatWorld.y) - 0.24,
    (bollardTie.z + bowCleatWorld.z) * 0.5
  );
  const mooringLineMesh = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(bollardTie, moorMid, bowCleatWorld), 14, 0.020, 6, false),
    ropeMat
  );
  mooringLineMesh.castShadow = true;
  group.add(mooringLineMesh);

  // 4. Boardable Wooden Alpine Rowboat + Articulated Rowing Oars
  const boatGroup = new THREE.Group();
  boatGroup.position.copy(boatPivotPos);
  boatGroup.rotation.order = 'YXZ';
  boatGroup.rotation.y = boatBaseYaw;
  group.add(boatGroup);

  const boatMesh = new THREE.Mesh(buildMooredRowboatGeo(), boatMat);
  boatMesh.castShadow = true;
  boatMesh.receiveShadow = true;
  boatGroup.add(boatMesh);

  const oarLeftMesh = new THREE.Mesh(buildSingleOarGeo(-1), boatMat);
  oarLeftMesh.position.set(-0.58, 0.45, -0.08);
  oarLeftMesh.rotation.order = 'YXZ';
  oarLeftMesh.castShadow = true;
  boatGroup.add(oarLeftMesh);

  const oarRightMesh = new THREE.Mesh(buildSingleOarGeo(1), boatMat);
  oarRightMesh.position.set(0.58, 0.45, -0.08);
  oarRightMesh.rotation.order = 'YXZ';
  oarRightMesh.castShadow = true;
  boatGroup.add(oarRightMesh);

  const boatControl = {
    x: boatPivotPos.x,
    z: boatPivotPos.z,
    yaw: boatBaseYaw,
    homeX: boatPivotPos.x,
    homeZ: boatPivotPos.z,
    homeYaw: boatBaseYaw,
    moored: true,
    boarded: false,
    speed: 0,
    steer: 0,
    strokePhase: 0,
    deployBlend: 0,
    heave: 0,
    pitch: 0,
    roll: 0,
  };

  // 5. Brass Hurricane Oil Lantern atop Front-Right Bollard (LatheGeometry + auto-lit at twilight/night)
  const { metalGeo, glassGeo, flameGeo } = buildHurricaneLanternGeos();
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(frontRightBollardPos.x, frontRightBollardPos.y, frontRightBollardPos.z);
  group.add(lanternGroup);

  const lanternMetalMesh = new THREE.Mesh(metalGeo, brassMat);
  lanternMetalMesh.castShadow = true;
  lanternMetalMesh.receiveShadow = true;
  lanternGroup.add(lanternMetalMesh);

  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xd8d2c5,
    emissive: new THREE.Color(0xff9a38),
    emissiveIntensity: 0.0,
    roughness: 0.18,
    metalness: 0.08,
    transparent: true,
    opacity: 0.52,
  });
  const lanternGlassMesh = new THREE.Mesh(glassGeo, lanternGlassMat);
  lanternGroup.add(lanternGlassMesh);

  const flameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(6.2, 3.3, 1.0), // HDR warm flame core for natural subtle Bloom & reflection
    transparent: true,
    opacity: 0.0,
  });
  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  lanternGroup.add(flameMesh);

  const haloMat = new THREE.SpriteMaterial({
    map: textures.lanternHaloTex,
    color: new THREE.Color(2.4, 1.35, 0.55),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(0, 0.225, 0);
  haloSprite.scale.set(1.25, 1.25, 1.0);
  lanternGroup.add(haloSprite);

  const lanternLight = new THREE.PointLight(0xff9b3d, 0.0, 20, 1.55);
  lanternLight.position.set(0, 0.25, 0);
  lanternGroup.add(lanternLight);

  const lanternWorldPos = new THREE.Vector3(
    frontRightBollardPos.x,
    frontRightBollardPos.y + 0.24,
    frontRightBollardPos.z
  );
  const lanternState = {
    pos: lanternWorldPos,
    intensity: 0.0,
  };

  // 6. Batched Alpine Trail Cairns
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

  // 7. Batched Fallen Mossy Driftwood Logs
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


  // 8. Opposite-Shore Nordic Timber Refuge Cabin + GPU Chimney Smoke Plume (Slice 6B)
  const cabinGroup = new THREE.Group();
  cabinGroup.position.set(CABIN.x, CABIN.floorY, CABIN.z);
  cabinGroup.rotation.y = CABIN.yaw;
  group.add(cabinGroup);

  const cabinLogMat = new THREE.MeshStandardMaterial({
    map: textures.cabinLogTex,
    roughness: 0.90,
    metalness: 0.02,
    vertexColors: true,
  });
  enhancePropMaterial(cabinLogMat);

  const cabinRoofMat = new THREE.MeshStandardMaterial({
    map: textures.woodTex,
    color: 0x4b4640,
    roughness: 0.88,
    metalness: 0.03,
    vertexColors: true,
  });
  // Roof snow dusting synced with winter/snow weather
  cabinRoofMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRWorldPos;\nvarying vec3 vRWorldN;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vRWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRWorldN = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWetness;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uSnowCover;
        varying vec3 vRWorldPos;
        varying vec3 vRWorldN;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float roofSnow = smoothstep(0.32, 0.72, normalize(vRWorldN).y) * uSnowCover;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.98), roofSnow * 0.92);
        diffuseColor.rgb *= mix(1.0, 0.65, uWetness * (1.0 - roofSnow));`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        float rDist = length(cameraPosition - vRWorldPos);
        float rFog = clamp(1.0 - exp(-pow(max(0.0, rDist * uFogDensity), 1.38)), 0.0, 0.94);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, rFog);
        #include <dithering_fragment>`
      );
  };

  const cabinWindowMat = new THREE.MeshStandardMaterial({
    map: textures.cabinWindowTex,
    emissive: new THREE.Color(0xff9c38),
    emissiveMap: textures.cabinWindowTex,
    emissiveIntensity: 0.25,
    roughness: 0.24,
    metalness: 0.05,
  });
  cabinWindowMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWWorldPos;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vWWorldPos;`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        float wDist = length(cameraPosition - vWWorldPos);
        float wFog = clamp(1.0 - exp(-pow(max(0.0, wDist * uFogDensity), 1.38)), 0.0, 0.94);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, wFog);
        #include <dithering_fragment>`
      );
  };

  const { stoneGeo: cabStoneGeo, logGeo: cabLogGeo, roofGeo: cabRoofGeo, windowGeo: cabWinGeo } = buildNordicCabinGeos();
  const cabStoneMesh = new THREE.Mesh(cabStoneGeo, cairnMat);
  cabStoneMesh.castShadow = true;
  cabStoneMesh.receiveShadow = true;
  const cabLogMesh = new THREE.Mesh(cabLogGeo, cabinLogMat);
  cabLogMesh.castShadow = true;
  cabLogMesh.receiveShadow = true;
  const cabRoofMesh = new THREE.Mesh(cabRoofGeo, cabinRoofMat);
  cabRoofMesh.castShadow = true;
  cabRoofMesh.receiveShadow = true;
  const cabWinMesh = new THREE.Mesh(cabWinGeo, cabinWindowMat);
  cabinGroup.add(cabStoneMesh, cabLogMesh, cabRoofMesh, cabWinMesh);

  const cabinLight = new THREE.PointLight(0xff9f40, 0.0, 26, 1.5);
  cabinLight.position.set(0.5, 1.8, 2.6);
  cabinGroup.add(cabinLight);

  // World positions for chimney smoke, hearth HRTF audio, and lake window reflection
  const cosCab = Math.cos(CABIN.yaw);
  const sinCab = Math.sin(CABIN.yaw);
  const chimneyWorldPos = new THREE.Vector3(
    CABIN.x + 1.55 * cosCab - 1.15 * sinCab,
    CABIN.floorY + 5.42,
    CABIN.z - 1.55 * sinCab - 1.15 * cosCab
  );
  const cabinWindowWorldPos = new THREE.Vector3(
    CABIN.x + 1.0 * cosCab + 2.0 * sinCab,
    CABIN.floorY + 1.55,
    CABIN.z - 1.0 * sinCab + 2.0 * cosCab
  );
  const cabinHearthPos = new THREE.Vector3(CABIN.x, CABIN.floorY + 1.2, CABIN.z);

  // GPU-animated wispy chimney smoke plume (24 billboard puffs, 1 draw call, zero per-frame JS allocs)
  const SMOKE_COUNT = 24;
  const smokePlane = new THREE.PlaneGeometry(1, 1);
  const smokeUniforms = {
    uTex: { value: textures.smokeTex },
    uTime: { value: 0 },
    uWind: { value: 0.45 },
    uOrigin: { value: chimneyWorldPos },
    uColor: { value: new THREE.Color(0.84, 0.88, 0.92) },
    uOpacity: { value: 0.65 },
  };
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: smokeUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uWind;
      uniform vec3 uOrigin;
      varying vec2 vUv;
      varying float vLife;
      void main() {
        vUv = uv;
        float life = fract(uTime * 0.085 + aSeed);
        vLife = life;
        // Buoyant rise + wind drift + gentle helical curl
        float rise = life * 16.5;
        float drift = (life * life) * (3.2 + uWind * 13.5);
        vec3 center = uOrigin + vec3(
          drift + sin(uTime * 0.7 + aSeed * 18.0) * life * 1.4,
          rise,
          drift * 0.34 + cos(uTime * 0.55 + aSeed * 14.0) * life * 1.1
        );
        float sz = 0.75 + life * 4.2;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = center + right * position.x * sz + up * position.y * sz;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform sampler2D uTex;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vLife;
      void main() {
        float texA = texture2D(uTex, vUv).a;
        float env = smoothstep(0.0, 0.14, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
        float a = texA * env * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const smokeSeeds = new Float32Array(SMOKE_COUNT);
  for (let i = 0; i < SMOKE_COUNT; i++) smokeSeeds[i] = i / SMOKE_COUNT;
  const smokeInstGeo = new THREE.InstancedBufferGeometry();
  smokeInstGeo.index = smokePlane.index;
  smokeInstGeo.attributes.position = smokePlane.attributes.position;
  smokeInstGeo.attributes.uv = smokePlane.attributes.uv;
  smokeInstGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(smokeSeeds, 1));
  const smokeMesh = new THREE.Mesh(smokeInstGeo, smokeMat);
  smokeMesh.frustumCulled = false;
  smokeMesh.renderOrder = 5;
  scene.add(smokeMesh);

  const cabinState = {
    windowPos: cabinWindowWorldPos,
    hearthPos: cabinHearthPos,
    glow: 0.0,
  };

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

  function update(dt, elapsed, skyState, weatherState, seasonState = null) {
    sharedUniforms.uWetness.value = weatherState.wetness;
    sharedUniforms.uFogColor.value.copy(skyState.fogColor);
    sharedUniforms.uFogDensity.value = 0.0021 * weatherState.fogMult;

    // Wave-driven buoyancy & articulated wooden oar animation
    const wind = weatherState.effectiveWind;
    const waveAmp = 0.022 + wind * 0.048;
    const heave = Math.sin(elapsed * 1.45 + 0.4) * waveAmp + Math.sin(elapsed * 2.35) * waveAmp * 0.35;
    const waveRoll = Math.sin(elapsed * 1.18 + 1.2) * (0.026 + wind * 0.048);
    const wavePitch = Math.cos(elapsed * 1.52) * (0.015 + wind * 0.028);
    const yawSway = boatControl.moored ? Math.sin(elapsed * 0.42) * (0.030 + wind * 0.038) : 0.0;

    // Slight bow lift under thrust + lean into turn while actively rowing
    const rowPitch = boatControl.boarded ? Math.min(0.055, Math.max(-0.04, boatControl.speed * 0.010)) : 0.0;
    const rowRoll = boatControl.boarded ? -boatControl.steer * 0.045 : 0.0;

    boatControl.heave = heave;
    boatControl.pitch = wavePitch + rowPitch;
    boatControl.roll = waveRoll + rowRoll;

    boatGroup.position.set(boatControl.x, WORLD.WATER_LEVEL + 0.06 + heave, boatControl.z);
    boatGroup.rotation.set(boatControl.pitch, boatControl.yaw + yawSway, boatControl.roll);
    mooringLineMesh.visible = boatControl.moored;

    // Smoothly deploy oars outward when boarded, tuck neatly inside hull when unmanned
    const targetDeploy = boatControl.boarded ? 1.0 : 0.0;
    const deployRate = 1.0 - Math.exp(-7.5 * Math.min(0.05, Math.max(0.001, dt)));
    boatControl.deployBlend += (targetDeploy - boatControl.deployBlend) * deployRate;
    const d = boatControl.deployBlend;

    // Rhythmic rowing sweep (left/right differential when turning)
    const rowEffort = boatControl.boarded ? Math.min(1.0, Math.abs(boatControl.speed) * 0.35 + Math.abs(boatControl.steer) * 0.65) : 0.0;
    const ph = boatControl.strokePhase;
    const leftSweep = Math.sin(ph) * (0.44 * rowEffort) * (1.0 + boatControl.steer * 0.35);
    const rightSweep = Math.sin(ph) * (0.44 * rowEffort) * (1.0 - boatControl.steer * 0.35);
    const bladeDip = Math.cos(ph) * (0.20 * rowEffort) - 0.16;

    // Left oar: tucked (y=-1.40, z=0.06) <-> deployed rowing (y=leftSweep, z=bladeDip)
    oarLeftMesh.rotation.y = THREE.MathUtils.lerp(-1.40, leftSweep, d);
    oarLeftMesh.rotation.z = THREE.MathUtils.lerp(0.06, bladeDip, d);
    oarLeftMesh.rotation.x = THREE.MathUtils.lerp(0.04, Math.sin(ph) * 0.25 * rowEffort, d);

    // Right oar: tucked (y=+1.40, z=-0.06) <-> deployed rowing (y=-rightSweep, z=-bladeDip)
    oarRightMesh.rotation.y = THREE.MathUtils.lerp(1.40, -rightSweep, d);
    oarRightMesh.rotation.z = THREE.MathUtils.lerp(-0.06, -bladeDip, d);
    oarRightMesh.rotation.x = THREE.MathUtils.lerp(0.04, Math.sin(ph) * 0.25 * rowEffort, d);

    // Auto-ignite brass hurricane lantern at twilight, night, or heavy storm gloom
    const gloomBoost = weatherState.cloudDarkness > 0.42 ? (weatherState.cloudDarkness - 0.42) * 1.4 : 0.0;
    const darkMask = THREE.MathUtils.clamp(
      (1.0 - THREE.MathUtils.smoothstep(skyState.sunElev, -0.02, 0.16)) + gloomBoost * 0.55,
      0.0,
      1.0
    );

    // Subtle organic flame flicker modulated by mountain wind
    const flicker =
      1.0 +
      Math.sin(elapsed * 9.3) * 0.055 +
      Math.sin(elapsed * 17.7 + 1.3) * 0.035 * (0.6 + wind * 0.9);
    const lit = darkMask * flicker;

    lanternLight.intensity = lit * 3.8;
    lanternGlassMat.emissiveIntensity = lit * 2.8;
    lanternGlassMat.opacity = 0.46 + darkMask * 0.36;
    flameMat.opacity = darkMask;
    flameMesh.visible = darkMask > 0.01;
    flameMesh.scale.set(
      1.0 + Math.sin(elapsed * 14.0) * 0.06,
      0.92 + flicker * 0.12,
      1.0 + Math.cos(elapsed * 12.5) * 0.06
    );
    haloSprite.visible = darkMask > 0.01;
    haloMat.opacity = darkMask * (0.62 + 0.14 * flicker);
    const haloSize = 1.05 + lit * 0.32;
    haloSprite.scale.set(haloSize, haloSize, 1.0);

    lanternState.intensity = lit;

    // Update Nordic Cabin snow roof, hearth window glow & GPU chimney smoke
    const winterAmt = seasonState ? seasonState.winter : 0.0;
    const weatherSnow = weatherState.snowLineDrop > 4.0 ? Math.min(1.0, weatherState.snowLineDrop / 17.5) : 0.0;
    sharedUniforms.uSnowCover.value = Math.min(1.0, Math.max(winterAmt * 0.95, weatherSnow * 0.72));

    const cabGlow = Math.max(0.18, darkMask * 1.15) * (0.94 + Math.sin(elapsed * 7.8 + 0.7) * 0.06);
    cabinWindowMat.emissiveIntensity = cabGlow * 2.4;
    cabinLight.intensity = darkMask * 3.4 * (0.94 + Math.sin(elapsed * 8.4) * 0.06);
    cabinState.glow = darkMask * (0.92 + Math.sin(elapsed * 7.8) * 0.08);

    smokeUniforms.uTime.value = elapsed;
    smokeUniforms.uWind.value = wind;
    smokeUniforms.uColor.value.copy(skyState.fogColor).lerp(skyState.sunColor, 0.16);
    smokeUniforms.uOpacity.value = 0.62 * (1.0 - skyState.nightFactor * 0.45);

    return { lanternState, cabinState };
  }

  function resetBoatToPier() {
    boatControl.x = boatControl.homeX;
    boatControl.z = boatControl.homeZ;
    boatControl.yaw = boatControl.homeYaw;
    boatControl.moored = true;
    boatControl.boarded = false;
    boatControl.speed = 0;
    boatControl.steer = 0;
  }

  return {
    group,
    lanternState,
    cabinState,
    smokeMesh,
    boatControl,
    resetBoatToPier,
    getWalkableDeckHeight,
    update,
  };
}
