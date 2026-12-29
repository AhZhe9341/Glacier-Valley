import * as THREE from 'three';

// Shared GLSL cloud density function used by Sky, Terrain, and Water for synchronized moving cloud shadows
export const SHARED_CLOUD_GLSL = /* glsl */ `
float cHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float cNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(cHash(i), cHash(i + vec2(1.0, 0.0)), u.x),
    mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float cFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * cNoise(p);
    p = rot * p * 2.05;
    a *= 0.50;
  }
  return v;
}
float sampleCloudDensity(vec2 worldXZ, float time, float windSpeed, float cloudCover) {
  vec2 drift = vec2(time * (1.8 + windSpeed * 4.5), time * (0.65 + windSpeed * 1.4));
  vec2 p = (worldXZ + drift) * 0.0024;
  float n1 = cFbm(p);
  float n2 = cFbm(p * 2.2 - drift * 0.0011 + vec2(4.2, -1.9));
  float raw = n1 * 0.68 + n2 * 0.32;
  float threshold = mix(0.66, 0.24, clamp(cloudCover, 0.0, 1.0));
  return smoothstep(threshold, threshold + 0.28, raw);
}
`;

export function createSkyAndLight(scene) {
  // Primary Sun / Moon directional light with PCF soft shadows
  const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 260;
  const shadowExtent = 78;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.06;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Atmospheric hemisphere fill
  const hemiLight = new THREE.HemisphereLight(0x88b0d8, 0x3b4238, 0.72);
  scene.add(hemiLight);

  // Subtle moonlight / distant lightning fill
  const lightningLight = new THREE.DirectionalLight(0xcbe2ff, 0.0);
  scene.add(lightningLight);

  // Atmospheric Rayleigh + Mie Sky + Volumetric Cloud Dome
  const skyUniforms = {
    uSunDir: { value: new THREE.Vector3(0.4, 0.3, -0.8).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.4, -0.3, 0.8).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.9, 0.76) },
    uZenithColor: { value: new THREE.Color(0.14, 0.32, 0.58) },
    uHorizonColor: { value: new THREE.Color(0.64, 0.76, 0.86) },
    uFogColor: { value: new THREE.Color(0.60, 0.70, 0.78) },
    uTime: { value: 0 },
    uWindSpeed: { value: 0.45 },
    uCloudCover: { value: 0.34 },
    uCloudDarkness: { value: 0.0 },
    uNightFactor: { value: 0.0 },
    uLightningDir: { value: new THREE.Vector3(0.2, 0.35, -0.9).normalize() },
    uLightningFlash: { value: 0.0 },
    uAuroraStrength: { value: 0.0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uSunColor;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform float uTime;
      uniform float uWindSpeed;
      uniform float uCloudCover;
      uniform float uCloudDarkness;
      uniform float uNightFactor;
      uniform vec3 uLightningDir;
      uniform float uLightningFlash;
      uniform float uAuroraStrength;

      varying vec3 vWorldDir;
      ${SHARED_CLOUD_GLSL}

      float starHash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = max(dir.y, 0.0);

        // Rayleigh gradient + horizon atmospheric scattering
        float hPow = pow(max(0.0, 1.0 - elev), 3.2);
        vec3 sky = mix(uZenithColor, uHorizonColor, hPow);

        // Mie forward scattering halo around sun
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float mieWide = pow(max(0.0, sunDot), 5.0) * 0.38;
        float mieTight = pow(max(0.0, sunDot), 48.0) * 0.75;
        float sunDisc = smoothstep(0.99935, 0.99972, sunDot);
        float dayVis = smoothstep(-0.08, 0.14, uSunDir.y);
        float overcastAtten = 1.0 - uCloudDarkness * 0.85;
        sky += uSunColor * (mieWide + mieTight) * dayVis * overcastAtten;
        sky += uSunColor * sunDisc * 9.5 * dayVis * (1.0 - uCloudCover * 0.65);

        // Subtle moon disc & halo at night
        float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
        float moonVis = smoothstep(0.02, 0.25, uMoonDir.y) * uNightFactor;
        sky += vec3(0.55, 0.68, 0.85) * pow(max(0.0, moonDot), 16.0) * 0.22 * moonVis * overcastAtten;
        sky += vec3(0.85, 0.92, 1.0) * smoothstep(0.9995, 0.99975, moonDot) * 2.2 * moonVis * overcastAtten;

        // Stars + Milky Way band when dark & clear
        if (uNightFactor > 0.02 && dir.y > 0.02) {
          vec3 grid = floor(dir * 260.0);
          float s = starHash(grid);
          float star = smoothstep(0.9955, 0.9998, s);
          float twinkle = 0.72 + 0.28 * sin(uTime * 2.5 + s * 80.0);
          // Milky way faint dusty band
          float mwProj = dot(dir, normalize(vec3(0.42, 0.28, -0.86))) * 3.8;
          float band = exp(-(mwProj * mwProj));
          float dust = cFbm(dir.xz * 4.5 + vec2(1.2, 3.4));
          vec3 mw = vec3(0.11, 0.14, 0.21) * band * dust * smoothstep(0.05, 0.35, dir.y);
          float skyClear = (1.0 - uCloudCover * 0.82);
          sky += (vec3(0.82, 0.88, 1.0) * star * twinkle * 1.45 + mw) * uNightFactor * skyClear * smoothstep(0.02, 0.22, dir.y);
        }


        // Photorealistic Nordic Aurora Borealis curtains across the northern peaks (rendered behind clouds)
        if (uAuroraStrength > 0.005 && dir.y > 0.025 && dir.z < 0.42) {
          float northMask = smoothstep(0.42, -0.22, dir.z);
          float elevMask = smoothstep(0.025, 0.16, dir.y) * smoothstep(0.86, 0.24, dir.y);
          vec2 baseP = dir.xz / (dir.y + 0.16);
          vec3 auroraSum = vec3(0.0);

          for (int i = 0; i < 5; i++) {
            float fi = float(i) / 4.0;
            // Project onto 5 ascending ionospheric altitude shells
            vec2 p = baseP * (1.08 + fi * 0.26);
            float drift = uTime * 0.065;
            float fold = cFbm(vec2(p.x * 0.42 + drift, p.y * 0.28 - drift * 0.4));
            float waveA = sin(p.x * 1.15 + uTime * 0.085 + fold * 4.2) * 0.48;
            float waveB = cos(p.x * 0.85 - uTime * 0.062 + fold * 3.1) * 0.38;

            // Two sweeping northern curtain arcs
            float arc1 = exp(-abs(p.y + 1.38 + waveA) * 3.1);
            float arc2 = exp(-abs(p.y + 2.35 + waveB) * 2.35) * 0.74;

            // Fine vertical geomagnetic ray striations
            float stria = cNoise(vec2(p.x * 6.8 + waveA * 2.2 + fi * 0.35, p.y * 1.4 - uTime * 0.055));
            float rayMod = 0.38 + 0.62 * smoothstep(0.22, 0.84, stria);

            // Physical emission spectrum: 557.7nm oxygen emerald at lower edge -> glacial teal -> 630nm muted violet top
            vec3 cLow = vec3(0.16, 0.82, 0.48);
            vec3 cMid = vec3(0.14, 0.56, 0.58);
            vec3 cTop = vec3(0.44, 0.20, 0.58);
            vec3 layerCol = mix(mix(cLow, cMid, smoothstep(0.0, 0.55, fi)), cTop, smoothstep(0.48, 1.0, fi));

            // Crisp bright bottom curtain edge, wispy fading top
            float altWeight = mix(1.0, 0.24, fi);
            auroraSum += layerCol * (arc1 + arc2) * rayMod * altWeight;
          }

          float clearSky = 1.0 - uCloudCover * 0.62;
          sky += auroraSum * northMask * elevMask * clearSky * uAuroraStrength * 0.42;
        }

        // Volumetric-feel FBM cloud dome projected onto cloud ceiling plane (y = 260m)
        if (dir.y > 0.015) {
          float planeT = 260.0 / max(dir.y, 0.055);
          vec2 cloudXZ = dir.xz * planeT;
          float dens = sampleCloudDensity(cloudXZ, uTime, uWindSpeed, uCloudCover);

          // Sample offset toward sun for directional self-shadowing & silver lining
          vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 28.0;
          float densSun = sampleCloudDensity(cloudXZ + sunStep, uTime, uWindSpeed, uCloudCover);
          float lit = clamp(0.68 + (dens - densSun) * 1.65, 0.15, 1.25);

          vec3 cloudBright = mix(vec3(0.96, 0.97, 0.99), uSunColor * 1.15, 0.45);
          cloudBright = mix(cloudBright, vec3(0.14, 0.18, 0.26), uNightFactor * 0.92);
          vec3 cloudShadow = mix(uHorizonColor * 0.56, vec3(0.05, 0.07, 0.12), uNightFactor * 0.9);
          cloudShadow *= (1.0 - uCloudDarkness * 0.52);
          cloudBright *= (1.0 - uCloudDarkness * 0.42);

          vec3 cloudCol = mix(cloudShadow, cloudBright, clamp(lit, 0.0, 1.0));
          // Silver lining near sun
          float silver = pow(max(0.0, sunDot), 12.0) * (1.0 - dens * 0.65) * dayVis * 0.65;
          cloudCol += uSunColor * silver * (1.0 - uCloudDarkness * 0.5);

          // Distant storm lightning illuminating cloud underside
          if (uLightningFlash > 0.001) {
            float lDot = max(dot(dir, normalize(uLightningDir)), 0.0);
            float lGlow = pow(max(0.0, lDot), 3.0) * 1.6 + 0.35;
            cloudCol += vec3(0.72, 0.86, 1.0) * uLightningFlash * lGlow * (0.4 + dens * 0.9);
          }

          float horizonFade = smoothstep(0.015, 0.22, dir.y);
          float alpha = dens * horizonFade * 0.92;
          sky = mix(sky, cloudCol, alpha);
        }

        // Below-horizon fog blend
        sky = mix(uFogColor, sky, smoothstep(-0.08, 0.06, dir.y));

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(580, 40, 24), skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  // Reusable vectors & colors (zero per-frame allocations)
  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const sunColor = new THREE.Color();
  const zenithColor = new THREE.Color();
  const horizonColor = new THREE.Color();
  const fogColor = new THREE.Color();
  const shadowAnchor = new THREE.Vector3();

  // Palette keyframes (natural alpine photography, linear-friendly)
  const cNightZenith = new THREE.Color(0x050a14);
  const cDawnZenith = new THREE.Color(0x1f365c);
  const cDayZenith = new THREE.Color(0x1c4a82);
  const cDuskZenith = new THREE.Color(0x1d2b4f);

  const cNightHorizon = new THREE.Color(0x0c1524);
  const cDawnHorizon = new THREE.Color(0xc97e59);
  const cDayHorizon = new THREE.Color(0x9ab8cf);
  const cDuskHorizon = new THREE.Color(0xd17148);

  const cSunDawn = new THREE.Color(0xffa463);
  const cSunDay = new THREE.Color(0xfff4e4);
  const cSunDusk = new THREE.Color(0xff8247);
  const cMoonCol = new THREE.Color(0x7ca2cc);

  const cOvercastSky = new THREE.Color(0x4c5864);
  const cStormSky = new THREE.Color(0x28313c);
  const cAuroraAmbient = new THREE.Color(0x226856);
  const cWinterZenith = new THREE.Color(0x163c6e);
  const cMuteTmp = new THREE.Color();

  function update(timeOfDay, elapsed, cameraPos, weatherState, lightningState, seasonState = null, auroraEnabled = true) {
    // Solar arc: 6:00 sunrise (east +X), 12:00 zenith (south-ish), 18:00 sunset (west -X)
    const sunAngle = ((timeOfDay - 6.0) / 24.0) * Math.PI * 2.0;
    const elev = Math.sin(sunAngle);
    const horiz = Math.cos(sunAngle);
    // Slight northern alpine tilt so sun sweeps across the valley peaks dramatically
    sunDir.set(horiz * 0.92, elev, -0.38 * Math.cos(sunAngle * 0.5) - 0.25).normalize();
    moonDir.copy(sunDir).negate();

    const dayFactor = THREE.MathUtils.smoothstep(elev, -0.06, 0.26);
    const nightFactor = 1.0 - THREE.MathUtils.smoothstep(elev, -0.14, 0.08);
    const isMorning = timeOfDay < 12.0;
    const twilight = Math.exp(-Math.pow((elev - 0.04) * 7.5, 2.0));

    // Interpolate sky palette
    if (isMorning) {
      zenithColor.copy(cNightZenith).lerp(cDayZenith, dayFactor).lerp(cDawnZenith, twilight * 0.65);
      horizonColor.copy(cNightHorizon).lerp(cDayHorizon, dayFactor).lerp(cDawnHorizon, twilight * 0.85);
      sunColor.copy(cSunDawn).lerp(cSunDay, THREE.MathUtils.smoothstep(elev, 0.02, 0.38));
    } else {
      zenithColor.copy(cNightZenith).lerp(cDayZenith, dayFactor).lerp(cDuskZenith, twilight * 0.72);
      horizonColor.copy(cNightHorizon).lerp(cDayHorizon, dayFactor).lerp(cDuskHorizon, twilight * 0.90);
      sunColor.copy(cSunDusk).lerp(cSunDay, THREE.MathUtils.smoothstep(elev, 0.02, 0.38));
    }

    // Overcast / storm atmospheric muting
    const overcast = weatherState.cloudDarkness;
    const targetMute = weatherState.stormEnergy > 0.5 ? cStormSky : cOvercastSky;
    const nightScale = 1.0 - nightFactor * 0.82;
    cMuteTmp.copy(targetMute).multiplyScalar(nightScale);
    zenithColor.lerp(cMuteTmp, overcast * 0.82);
    cMuteTmp.copy(targetMute).multiplyScalar(nightScale * 1.15);
    horizonColor.lerp(cMuteTmp, overcast * 0.78);

    // Crisp high-latitude winter sky shift
    const winterAmt = seasonState ? seasonState.winter : 0.0;
    if (winterAmt > 0.01) {
      zenithColor.lerp(cWinterZenith, winterAmt * dayFactor * 0.35);
    }

    // Photorealistic aurora activity: peaks during clear dark nights, boosted in autumn/winter
    const auroraBoost = seasonState ? seasonState.auroraBoost : 1.0;
    const clearNightMask = nightFactor * Math.max(0.0, 1.0 - weatherState.cloudDarkness * 1.45);
    const slowPulse = 0.82 + 0.18 * Math.sin(elapsed * 0.14) * Math.cos(elapsed * 0.07);
    const auroraStrength = auroraEnabled
      ? THREE.MathUtils.clamp(clearNightMask * auroraBoost * slowPulse, 0.0, 1.35)
      : 0.0;

    fogColor.copy(horizonColor).lerp(zenithColor, 0.22);
    if (auroraStrength > 0.02) {
      fogColor.lerp(cAuroraAmbient, Math.min(0.20, auroraStrength * 0.14));
    }

    // Update sky dome position & uniforms
    skyMesh.position.copy(cameraPos);
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uMoonDir.value.copy(moonDir);
    skyUniforms.uSunColor.value.copy(sunColor);
    skyUniforms.uZenithColor.value.copy(zenithColor);
    skyUniforms.uHorizonColor.value.copy(horizonColor);
    skyUniforms.uFogColor.value.copy(fogColor);
    skyUniforms.uTime.value = elapsed;
    skyUniforms.uWindSpeed.value = weatherState.effectiveWind;
    skyUniforms.uCloudCover.value = weatherState.cloudCover;
    skyUniforms.uCloudDarkness.value = weatherState.cloudDarkness;
    skyUniforms.uNightFactor.value = nightFactor;
    skyUniforms.uLightningDir.value.copy(lightningState.dir);
    skyUniforms.uLightningFlash.value = lightningState.flash;
    skyUniforms.uAuroraStrength.value = auroraStrength;

    // Position primary light (Sun during day, Moon at night) with texel-snapped shadow target
    const activeDir = elev > -0.02 ? sunDir : moonDir;
    const snap = 2.0;
    shadowAnchor.set(
      Math.round(cameraPos.x / snap) * snap,
      0,
      Math.round(cameraPos.z / snap) * snap
    );
    sunLight.target.position.copy(shadowAnchor);
    sunLight.position.copy(shadowAnchor).addScaledVector(activeDir, 130);

    const sunStrength = Math.max(0, elev);
    if (elev > -0.02) {
      sunLight.color.copy(sunColor);
      sunLight.intensity = (0.45 + 2.65 * Math.pow(sunStrength, 0.55)) * (1.0 - overcast * 0.68);
    } else {
      sunLight.color.copy(cMoonCol);
      sunLight.intensity = (0.28 + 0.26 * Math.max(0, moonDir.y)) * (1.0 - overcast * 0.55);
    }

    // Hemisphere ambient fill
    hemiLight.color.copy(horizonColor).lerp(zenithColor, 0.35);
    hemiLight.groundColor.setRGB(
      0.16 * (1 - nightFactor * 0.78),
      0.18 * (1 - nightFactor * 0.75),
      0.15 * (1 - nightFactor * 0.70)
    );
    if (auroraStrength > 0.02) {
      hemiLight.color.lerp(cAuroraAmbient, Math.min(0.36, auroraStrength * 0.28));
    }
    hemiLight.intensity = (0.36 + 0.68 * dayFactor) * (1.0 - overcast * 0.25) + nightFactor * 0.22 + auroraStrength * 0.11;

    // Distant storm lightning directional burst
    lightningLight.position.copy(lightningState.dir).multiplyScalar(150);
    lightningLight.intensity = lightningState.flash * 4.2;

    return {
      sunDir,
      moonDir,
      sunColor,
      zenithColor,
      horizonColor,
      fogColor,
      dayFactor,
      nightFactor,
      twilight,
      sunElev: elev,
      auroraStrength,
    };
  }

  function setShadowMapSize(size) {
    const target = size || 2048;
    if (sunLight.shadow.mapSize.x === target && sunLight.shadow.mapSize.y === target) return;
    sunLight.shadow.mapSize.set(target, target);
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }

  return {
    sunLight,
    hemiLight,
    skyMesh,
    setShadowMapSize,
    update,
  };
}
