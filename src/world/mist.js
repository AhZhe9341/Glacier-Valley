import * as THREE from 'three';
import { WORLD } from '../config.js';

export function createLakeMistSystem(scene, textures, terrainDataTexture) {
  const MIST_COUNT = 28;
  const geo = new THREE.PlaneGeometry(1, 1);

  const uniforms = {
    uTex: { value: textures.mistTex },
    uTerrainData: { value: terrainDataTexture },
    uTerrainSize: { value: WORLD.TERRAIN_SIZE },
    uTime: { value: 0 },
    uWind: { value: 0.45 },
    uOpacity: { value: 0.35 },
    uColor: { value: new THREE.Color(0.84, 0.89, 0.94) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aAnchor;
      attribute vec3 aParams; // x = width, y = height, z = seed
      uniform float uTime;
      uniform float uWind;
      varying vec2 vUv;
      varying float vFade;
      varying vec3 vMWorldPos;

      void main() {
        vUv = uv;
        vec3 p = aAnchor;
        float drift = uTime * (0.55 + uWind * 1.45);
        p.x += sin(drift * 0.14 + aParams.z * 6.28) * 14.0;
        p.z += cos(drift * 0.11 + aParams.z * 4.13) * 12.0;
        p.y += sin(uTime * 0.25 + aParams.z * 9.0) * 0.45;

        // Cylindrical Y-axis billboard so mist softly hugs the water plane
        vec3 toCam = normalize(vec3(cameraPosition.x - p.x, 0.0, cameraPosition.z - p.z));
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        vec3 up = vec3(0.0, 1.0, 0.0);
        vec3 wp = p + right * (position.x * aParams.x) + up * (position.y * aParams.y);
        vMWorldPos = wp;

        float dist = length(cameraPosition - p);
        // Smoothly fade when camera enters the mist bank or far away
        vFade = smoothstep(8.0, 26.0, dist) * (1.0 - smoothstep(130.0, 220.0, dist));
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform sampler2D uTex;
      uniform sampler2D uTerrainData;
      uniform float uTerrainSize;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vFade;
      varying vec3 vMWorldPos;

      void main() {
        float texA = texture2D(uTex, vUv).a;
        float vertSoft = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
        // Softly feather mist where billboard intersects rising shoreline or hills
        vec2 duv = vMWorldPos.xz / uTerrainSize + 0.5;
        float groundH = texture2D(uTerrainData, duv).r;
        float terrainSoft = smoothstep(0.05, 1.75, vMWorldPos.y - groundH);
        float a = texA * vertSoft * terrainSoft * vFade * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });

  const anchors = new Float32Array(MIST_COUNT * 3);
  const params = new Float32Array(MIST_COUNT * 3);
  for (let i = 0; i < MIST_COUNT; i++) {
    const ang = (i / MIST_COUNT) * Math.PI * 2 + (i % 3) * 0.4;
    const rad = i < 6 ? 12 + i * 7 : 26 + ((i * 19) % 34);
    anchors[i * 3] = Math.cos(ang) * rad;
    anchors[i * 3 + 1] = WORLD.WATER_LEVEL + 1.8 + (i % 4) * 0.7;
    anchors[i * 3 + 2] = Math.sin(ang) * rad;
    params[i * 3] = 28 + (i % 5) * 9;
    params[i * 3 + 1] = 5.5 + (i % 3) * 2.4;
    params[i * 3 + 2] = (i * 0.371) % 1.0;
  }

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = geo.index;
  instGeo.attributes.position = geo.attributes.position;
  instGeo.attributes.uv = geo.attributes.uv;
  instGeo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(anchors, 3));
  instGeo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 3));

  const mistMesh = new THREE.Mesh(instGeo, mat);
  mistMesh.frustumCulled = false;
  mistMesh.renderOrder = 4;
  scene.add(mistMesh);

  function update(elapsed, timeOfDay, skyState, weatherState) {
    // Strongest at dawn (04:30 – 09:00), light at dusk, boosted in Mist/Rain weather
    const dawnFactor = Math.exp(-Math.pow((timeOfDay - 6.4) / 2.2, 2.0));
    const duskFactor = Math.exp(-Math.pow((timeOfDay - 18.6) / 2.0, 2.0)) * 0.45;
    const weatherBoost =
      weatherState.id === 'mist'
        ? 0.65
        : Math.max(0, (weatherState.fogMult - 1.0) * 0.38);
    const windDisperse = Math.max(0.35, 1.0 - weatherState.effectiveWind * 0.42);
    const op = Math.min(0.85, (dawnFactor * 0.68 + duskFactor + weatherBoost) * windDisperse);

    mistMesh.visible = op > 0.015;
    if (!mistMesh.visible) return;

    uniforms.uTime.value = elapsed;
    uniforms.uWind.value = weatherState.effectiveWind;
    uniforms.uOpacity.value = op;
    uniforms.uColor.value.copy(skyState.fogColor).lerp(skyState.sunColor, skyState.twilight * 0.32);
  }

  return {
    mistMesh,
    update,
  };
}
