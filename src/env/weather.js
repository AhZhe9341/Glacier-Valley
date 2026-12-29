import * as THREE from 'three';
import { WEATHER_PRESETS } from '../config.js';

export function createWeatherSystem(scene) {
  let targetPreset = WEATHER_PRESETS.clear;
  const current = {
    id: 'clear',
    cloudCover: targetPreset.cloudCover,
    cloudDarkness: targetPreset.cloudDarkness,
    fogMult: targetPreset.fogMult,
    rainIntensity: targetPreset.rainIntensity,
    snowIntensity: targetPreset.snowIntensity,
    wetness: targetPreset.wetness,
    snowLineDrop: targetPreset.snowLineDrop,
    windBoost: targetPreset.windBoost,
    stormEnergy: targetPreset.stormEnergy,
    effectiveWind: 0.45,
  };

  // Lightning & Speed-of-Sound Thunder state
  const lightning = {
    flash: 0.0,
    dir: new THREE.Vector3(0.3, 0.32, -0.9).normalize(),
    cooldown: 4.5,
    subFlashes: 0,
    subTimer: 0,
    pendingThunders: [], // { triggerAt, distance, intensity }
    lastThunderText: '',
  };

  // GPU-looped Rain Streaks (InstancedMesh around camera)
  const RAIN_COUNT = 1600;
  const rainGeo = new THREE.PlaneGeometry(0.028, 1.35);
  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uWind: { value: 0.45 },
      uOpacity: { value: 0.0 },
      uTint: { value: new THREE.Color(0.76, 0.84, 0.92) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute float aSpeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uWind;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vUv = uv;
        vec3 box = vec3(52.0, 28.0, 52.0);
        vec3 p = aOffset;
        p.y -= uTime * (19.0 + aSpeed * 7.0);
        p.x += uTime * (2.5 + uWind * 5.2);
        p = mod(p - uCamPos + box * 0.5, box) - box * 0.5 + uCamPos;

        // Billboard horizontally toward camera while leaning with wind
        vec3 toCam = normalize(vec3(uCamPos.x - p.x, 0.0, uCamPos.z - p.z));
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        vec3 up = normalize(vec3(-uWind * 0.24, 1.0, 0.0));
        vec3 wp = p + right * position.x + up * position.y;
        float dist = length(p.xz - uCamPos.xz);
        vFade = (1.0 - smoothstep(14.0, 25.0, dist)) * smoothstep(1.2, 4.0, dist);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uOpacity;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        float streak = sin(vUv.y * 3.14159) * (1.0 - abs(vUv.x - 0.5) * 2.0);
        float a = streak * uOpacity * vFade * 0.42;
        if (a < 0.005) discard;
        gl_FragColor = vec4(uTint, a);
      }
    `,
  });

  const rainOffsets = new Float32Array(RAIN_COUNT * 3);
  const rainSpeeds = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainOffsets[i * 3] = (Math.random() - 0.5) * 52;
    rainOffsets[i * 3 + 1] = (Math.random() - 0.5) * 28;
    rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 52;
    rainSpeeds[i] = Math.random();
  }
  const rainInstGeo = new THREE.InstancedBufferGeometry();
  rainInstGeo.index = rainGeo.index;
  rainInstGeo.attributes.position = rainGeo.attributes.position;
  rainInstGeo.attributes.uv = rainGeo.attributes.uv;
  rainInstGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(rainOffsets, 3));
  rainInstGeo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(rainSpeeds, 1));
  const rainMesh = new THREE.Mesh(rainInstGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 6;
  scene.add(rainMesh);

  // GPU-looped Snowflakes
  const SNOW_COUNT = 1800;
  const snowGeo = new THREE.PlaneGeometry(0.11, 0.11);
  const snowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uWind: { value: 0.45 },
      uOpacity: { value: 0.0 },
      uTint: { value: new THREE.Color(0.92, 0.96, 1.0) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform float uWind;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vUv = uv;
        vec3 box = vec3(54.0, 26.0, 54.0);
        vec3 p = aOffset;
        p.y -= uTime * (1.5 + aSeed * 1.3);
        p.x += uTime * (0.9 + uWind * 2.6) + sin(uTime * 1.4 + aSeed * 25.0) * 0.9;
        p.z += cos(uTime * 1.1 + aSeed * 19.0) * 0.7;
        p = mod(p - uCamPos + box * 0.5, box) - box * 0.5 + uCamPos;

        vec4 mvPos = viewMatrix * vec4(p, 1.0);
        float sz = 0.75 + aSeed * 0.75;
        mvPos.xy += position.xy * sz;
        float dist = length(p.xz - uCamPos.xz);
        vFade = (1.0 - smoothstep(15.0, 26.0, dist)) * smoothstep(1.0, 3.0, dist);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision mediump float;
      uniform float uOpacity;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.25, d) * uOpacity * vFade * 0.85;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uTint, a);
      }
    `,
  });

  const snowOffsets = new Float32Array(SNOW_COUNT * 3);
  const snowSeeds = new Float32Array(SNOW_COUNT);
  for (let i = 0; i < SNOW_COUNT; i++) {
    snowOffsets[i * 3] = (Math.random() - 0.5) * 54;
    snowOffsets[i * 3 + 1] = (Math.random() - 0.5) * 26;
    snowOffsets[i * 3 + 2] = (Math.random() - 0.5) * 54;
    snowSeeds[i] = Math.random();
  }
  const snowInstGeo = new THREE.InstancedBufferGeometry();
  snowInstGeo.index = snowGeo.index;
  snowInstGeo.attributes.position = snowGeo.attributes.position;
  snowInstGeo.attributes.uv = snowGeo.attributes.uv;
  snowInstGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(snowOffsets, 3));
  snowInstGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(snowSeeds, 1));
  const snowMesh = new THREE.Mesh(snowInstGeo, snowMat);
  snowMesh.frustumCulled = false;
  snowMesh.renderOrder = 6;
  scene.add(snowMesh);

  let rainRippleTimer = 0;
  const rainTintBase = new THREE.Color(0xc8d8e8);
  const snowTintBase = new THREE.Color(0xffffff);

  function setWeather(id) {
    if (WEATHER_PRESETS[id]) {
      targetPreset = WEATHER_PRESETS[id];
      current.id = id;
    }
  }

  function triggerLightning(elapsed, intensity = 1.0) {
    const az = Math.random() * Math.PI * 2;
    const dist = 780 + Math.random() * 1750; // 0.78km – 2.53km away
    lightning.dir.set(Math.cos(az), 0.28 + Math.random() * 0.25, Math.sin(az)).normalize();
    lightning.flash = Math.min(1.3, 0.85 + Math.random() * 0.45) * intensity;
    lightning.subFlashes = Math.random() > 0.35 ? 1 + Math.floor(Math.random() * 2) : 0;
    lightning.subTimer = 0.08 + Math.random() * 0.12;

    // Real speed of sound in cold alpine air (~338 m/s)
    const delaySec = dist / 338.0;
    lightning.pendingThunders.push({
      triggerAt: elapsed + delaySec,
      distance: dist,
      intensity: intensity * (1.0 - (dist - 780) / 2600),
      dir: { x: lightning.dir.x, y: lightning.dir.y, z: lightning.dir.z },
    });
    lightning.lastThunderText = `闪电 ${(dist / 1000).toFixed(1)}km · 雷声 ${delaySec.toFixed(1)}s 后到达`;
  }

  function update(dt, elapsed, baseWind, cameraPos, skyState, callbacks = {}) {
    const lerpRate = Math.min(1, dt * 0.55); // ~2.5s smooth transition
    current.cloudCover += (targetPreset.cloudCover - current.cloudCover) * lerpRate;
    current.cloudDarkness += (targetPreset.cloudDarkness - current.cloudDarkness) * lerpRate;
    current.fogMult += (targetPreset.fogMult - current.fogMult) * lerpRate;
    current.rainIntensity += (targetPreset.rainIntensity - current.rainIntensity) * lerpRate;
    current.snowIntensity += (targetPreset.snowIntensity - current.snowIntensity) * lerpRate;
    current.wetness += (targetPreset.wetness - current.wetness) * lerpRate;
    current.snowLineDrop += (targetPreset.snowLineDrop - current.snowLineDrop) * lerpRate;
    current.windBoost += (targetPreset.windBoost - current.windBoost) * lerpRate;
    current.stormEnergy += (targetPreset.stormEnergy - current.stormEnergy) * lerpRate;
    current.effectiveWind = Math.max(0.05, Math.min(1.6, baseWind + current.windBoost));

    // Update GPU precipitation meshes
    rainMesh.visible = current.rainIntensity > 0.01;
    if (rainMesh.visible) {
      rainMat.uniforms.uTime.value = elapsed;
      rainMat.uniforms.uCamPos.value.copy(cameraPos);
      rainMat.uniforms.uWind.value = current.effectiveWind;
      rainMat.uniforms.uOpacity.value = current.rainIntensity;
      rainMat.uniforms.uTint.value.copy(skyState.horizonColor).lerp(rainTintBase, 0.45);
    }

    snowMesh.visible = current.snowIntensity > 0.01;
    if (snowMesh.visible) {
      snowMat.uniforms.uTime.value = elapsed;
      snowMat.uniforms.uCamPos.value.copy(cameraPos);
      snowMat.uniforms.uWind.value = current.effectiveWind;
      snowMat.uniforms.uOpacity.value = current.snowIntensity;
      snowMat.uniforms.uTint.value.copy(skyState.horizonColor).lerp(snowTintBase, 0.72);
    }

    // Random lake raindrop ripples during rain/storm
    if (current.rainIntensity > 0.08 && callbacks.onRainRipple) {
      rainRippleTimer -= dt;
      if (rainRippleTimer <= 0) {
        rainRippleTimer = (0.14 - current.rainIntensity * 0.08) + Math.random() * 0.09;
        const angle = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random()) * 44;
        callbacks.onRainRipple(Math.cos(angle) * rad, Math.sin(angle) * rad, 0.28 + current.rainIntensity * 0.24);
      }
    }

    // Distant storm lightning & speed-of-sound thunder queue
    lightning.flash = Math.max(0, lightning.flash - dt * 4.8);
    if (lightning.subFlashes > 0) {
      lightning.subTimer -= dt;
      if (lightning.subTimer <= 0) {
        lightning.flash = Math.max(lightning.flash, 0.55 + Math.random() * 0.45);
        lightning.subFlashes--;
        lightning.subTimer = 0.07 + Math.random() * 0.14;
      }
    }

    if (current.stormEnergy > 0.08) {
      lightning.cooldown -= dt * (0.4 + current.stormEnergy * 1.15);
      if (lightning.cooldown <= 0) {
        triggerLightning(elapsed, Math.min(1.0, current.stormEnergy * 1.1));
        lightning.cooldown = 5.5 + Math.random() * 11.0;
      }
    } else {
      lightning.lastThunderText = '';
    }

    // Dispatch arrived speed-of-sound thunders
    for (let i = lightning.pendingThunders.length - 1; i >= 0; i--) {
      const th = lightning.pendingThunders[i];
      if (elapsed >= th.triggerAt) {
        lightning.pendingThunders.splice(i, 1);
        if (callbacks.onThunder) callbacks.onThunder(th.distance, th.intensity, th.dir);
      }
    }

    return { weather: current, lightning };
  }

  return {
    current,
    lightning,
    rainMesh,
    snowMesh,
    setWeather,
    triggerLightning,
    update,
  };
}
