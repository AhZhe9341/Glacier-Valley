import * as THREE from 'three';
import { WORLD } from '../config.js';
import { SHARED_CLOUD_GLSL } from '../env/skyAndLight.js';

const MAX_RIPPLES = 20;

export function createWaterSystem(scene, renderer, terrainDataTexture) {
  // Half-resolution Planar Reflection RenderTarget
  const reflectionRT = new THREE.WebGLRenderTarget(512, 512, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const reflectCam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WORLD.WATER_LEVEL + 0.04);
  const qVec = new THREE.Vector4();
  const clipVec = new THREE.Vector4();
  const viewPlane = new THREE.Plane();
  const tmpTarget = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();

  // 20-slot dynamic ripple array: (x, z, startTime, strength)
  const ripples = [];
  for (let i = 0; i < MAX_RIPPLES; i++) {
    ripples.push(new THREE.Vector4(0, 0, -999, 0));
  }
  let rippleCursor = 0;
  let lastRippleTime = -999;
  const prevVis = new Array(16);

  const uniforms = {
    tReflection: { value: reflectionRT.texture },
    uTextureMatrix: { value: textureMatrix },
    uTerrainData: { value: terrainDataTexture },
    uTerrainSize: { value: WORLD.TERRAIN_SIZE },
    uWaterLevel: { value: WORLD.WATER_LEVEL },
    uTime: { value: 0 },
    uWindSpeed: { value: 0.45 },
    uCloudCover: { value: 0.34 },
    uCloudDarkness: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.6).normalize() },
    uMoonDir: { value: new THREE.Vector3(-0.4, 0.4, 0.6).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.92, 0.8) },
    uSkyHorizon: { value: new THREE.Color(0.60, 0.72, 0.82) },
    uSkyZenith: { value: new THREE.Color(0.16, 0.34, 0.58) },
    uFogColor: { value: new THREE.Color(0.60, 0.70, 0.78) },
    uFogDensity: { value: 0.0021 },
    uNightFactor: { value: 0.0 },
    uLanternPos: { value: new THREE.Vector3(15.34, 2.04, 36.1) },
    uLanternIntensity: { value: 0.0 },
    uCabinPos: { value: new THREE.Vector3(-9.5, 5.2, -59.5) },
    uCabinGlow: { value: 0.0 },
    uAuroraGlow: { value: 0.0 },
    uSeasonWinter: { value: 0.0 },
    uHasActiveRipples: { value: 0 },
    uRipples: { value: ripples },
  };

  const waterGeo = new THREE.PlaneGeometry(185, 185, 72, 72);
  waterGeo.rotateX(-Math.PI / 2);

  const waterMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindSpeed;
      uniform mat4 uTextureMatrix;
      varying vec3 vWorldPos;
      varying vec4 vReflectUv;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Subtle physical surface chop scaled by wind
        float chop = (sin(wp.x * 0.24 + uTime * 1.4) * cos(wp.z * 0.21 - uTime * 1.1)
                    + sin((wp.x - wp.z) * 0.48 + uTime * 2.1) * 0.45) * (0.015 + uWindSpeed * 0.045);
        wp.y += chop;
        vWorldPos = wp.xyz;
        vReflectUv = uTextureMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tReflection;
      uniform sampler2D uTerrainData;
      uniform float uTerrainSize;
      uniform float uWaterLevel;
      uniform float uTime;
      uniform float uWindSpeed;
      uniform float uCloudCover;
      uniform float uCloudDarkness;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uNightFactor;
      uniform vec3 uLanternPos;
      uniform float uLanternIntensity;
      uniform vec3 uCabinPos;
      uniform float uCabinGlow;
      uniform float uAuroraGlow;
      uniform float uSeasonWinter;
      uniform int uHasActiveRipples;
      uniform vec4 uRipples[${MAX_RIPPLES}];

      varying vec3 vWorldPos;
      varying vec4 vReflectUv;

      ${SHARED_CLOUD_GLSL}

      float waveHeight(vec2 p, float t, float wind) {
        float w = 0.0;
        w += sin(dot(p, vec2(0.42, 0.28)) + t * (1.5 + wind * 1.2)) * 0.38;
        w += sin(dot(p, vec2(-0.31, 0.54)) - t * (1.8 + wind * 1.4)) * 0.26;
        w += sin(dot(p, vec2(0.95, -0.78)) + t * (2.6 + wind * 2.0)) * 0.14;
        w += (cNoise(p * 0.65 + vec2(t * 0.55, -t * 0.38)) - 0.5) * 0.35;
        w += (cNoise(p * 2.1 - vec2(t * 1.1, t * 0.85)) - 0.5) * (0.14 + wind * 0.16);
        return w;
      }

      float caustic(vec2 p, float t) {
        float n1 = cNoise(p * 1.15 + vec2(t * 0.35, -t * 0.22));
        float n2 = cNoise(p * 1.75 - vec2(t * 0.28, t * 0.41));
        float ridge = 1.0 - abs(n1 - n2) * 2.6;
        return pow(clamp(ridge, 0.0, 1.0), 3.2);
      }

      void main() {
        vec2 duv = vWorldPos.xz / uTerrainSize + 0.5;
        float bedH = texture2D(uTerrainData, duv).r;
        float depth = max(0.0, uWaterLevel - bedH);
        if (depth <= 0.002 && gl_FrontFacing) discard;

        vec3 V = normalize(cameraPosition - vWorldPos);
        float dist = length(cameraPosition - vWorldPos);

        // Wind gust patches drifting across the glacial lake (anti-uniform roughness)
        vec2 gustUv = vWorldPos.xz * 0.022 + vec2(uTime * (0.08 + uWindSpeed * 0.16), uTime * 0.04);
        float gustPatch = smoothstep(0.38, 0.78, cFbm(gustUv));
        float localRough = clamp(0.14 + uWindSpeed * 0.36 + gustPatch * (0.24 + uWindSpeed * 0.26), 0.10, 0.92);

        // Multi-frequency wave normal + 20-slot interactive concentric ripples
        float eps = 0.22;
        float hC = waveHeight(vWorldPos.xz, uTime, uWindSpeed);
        float hX = waveHeight(vWorldPos.xz + vec2(eps, 0.0), uTime, uWindSpeed);
        float hZ = waveHeight(vWorldPos.xz + vec2(0.0, eps), uTime, uWindSpeed);
        vec2 grad = vec2(hX - hC, hZ - hC) / eps * (0.16 + localRough * 0.34);

        // Add interactive ripples (early-outs across entire lake when no ripples are active)
        float rippleFoam = 0.0;
        if (uHasActiveRipples > 0) {
          for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec4 rp = uRipples[i];
            float age = uTime - rp.z;
            if (age > 0.0 && age < 4.5 && rp.w > 0.001) {
              vec2 d = vWorldPos.xz - rp.xy;
              float r = length(d);
              float radius = age * 3.4;
              float env = exp(-abs(r - radius) * 1.45) * exp(-age * 0.72) * rp.w;
              if (env > 0.004) {
                float phase = (r - radius) * 5.8;
                float slopeR = cos(phase) * env * 1.35;
                grad += (d / max(0.05, r)) * slopeR;
                rippleFoam += max(0.0, sin(phase)) * env * 0.16;
              }
            }
          }
        }

        // Distance-based normal filtering prevents mirror-like aliasing
        float distFilter = 1.0 / (1.0 + dist * 0.0085);
        vec3 N = normalize(vec3(-grad.x * distFilter, 1.0, -grad.y * distFilter));
        if (!gl_FrontFacing) N = -N;

        // Shared FBM Cloud Shadow on water
        vec2 cloudProjXZ = vWorldPos.xz + uSunDir.xz * (260.0 / max(0.22, uSunDir.y));
        float cloudDens = sampleCloudDensity(cloudProjXZ, uTime, uWindSpeed, uCloudCover);
        float cloudShadow = 1.0 - cloudDens * (0.56 + uCloudDarkness * 0.22) * (1.0 - uNightFactor * 0.8);

        // Beer-Lambert glacier lake depth absorption (clear olive-pebble shallows -> deep alpine slate blue)
        vec3 shallowBed = vec3(0.20, 0.23, 0.20) * (1.0 - uNightFactor * 0.82);
        vec3 winterDeep = mix(vec3(0.022, 0.072, 0.125), vec3(0.006, 0.018, 0.036), uNightFactor);
        vec3 deepWater = mix(mix(vec3(0.035, 0.105, 0.145), vec3(0.008, 0.022, 0.038), uNightFactor), winterDeep, uSeasonWinter * 0.75);
        vec3 absorb = exp(-depth * vec3(0.55, 0.24, 0.19));
        vec3 waterBody = mix(deepWater, shallowBed, absorb);

        // Shallow sunlit caustics visible through clear glacial water
        float cStr = caustic(vWorldPos.xz * 0.85, uTime) * exp(-depth * 0.62) * smoothstep(0.05, 0.45, depth);
        float dayLit = smoothstep(-0.05, 0.25, uSunDir.y) * (1.0 - uCloudDarkness * 0.72) * cloudShadow;
        waterBody += uSunColor * cStr * 0.42 * dayLit;

        // Half-res Planar Reflection with anti-mirror wave stretching & 5-tap distance/roughness blur
        vec2 reflUv = vReflectUv.xy / max(0.0001, vReflectUv.w);
        vec2 distort = N.xz * (0.045 + localRough * 0.065) * clamp(1.0 / (0.35 + dist * 0.015), 0.25, 1.6);
        vec2 baseUv = clamp(reflUv + distort, 0.003, 0.997);
        float blurRad = (0.002 + localRough * 0.0065 + smoothstep(25.0, 140.0, dist) * 0.0055);
        vec3 reflCol = texture2D(tReflection, baseUv).rgb * 0.36;
        reflCol += texture2D(tReflection, clamp(baseUv + vec2(blurRad, 0.0), 0.003, 0.997)).rgb * 0.16;
        reflCol += texture2D(tReflection, clamp(baseUv - vec2(blurRad, 0.0), 0.003, 0.997)).rgb * 0.16;
        reflCol += texture2D(tReflection, clamp(baseUv + vec2(0.0, blurRad * 1.8), 0.003, 0.997)).rgb * 0.16;
        reflCol += texture2D(tReflection, clamp(baseUv - vec2(0.0, blurRad * 1.8), 0.003, 0.997)).rgb * 0.16;

        // Blend reflection slightly toward sky color in gust patches so it never looks like chrome
        vec3 skyFallback = mix(uSkyHorizon, uSkyZenith, clamp(V.y * 1.4, 0.0, 1.0));
        reflCol = mix(reflCol, skyFallback, clamp(gustPatch * 0.25 + localRough * 0.18, 0.0, 0.45));

        // Physical Fresnel (Schlick F0 = 0.02 for water)
        float cosTheta = max(dot(N, V), 0.0);
        float fresnel = 0.02 + 0.98 * pow(max(0.0, 1.0 - cosTheta), 5.0);
        fresnel = clamp(fresnel * (1.0 - localRough * 0.18), 0.03, 0.94);

        // Subtle emerald aurora shimmer across calm northern lake ripples (complements real-time planar aurora reflection)
        if (uAuroraGlow > 0.01 && gl_FrontFacing) {
          float northWater = smoothstep(45.0, -55.0, vWorldPos.z);
          float shimmer = 0.55 + 0.45 * sin(vWorldPos.x * 0.18 + uTime * 0.65 + N.x * 6.0);
          reflCol += vec3(0.08, 0.36, 0.24) * uAuroraGlow * northWater * shimmer * (0.28 + 0.42 * (1.0 - localRough));
        }

        vec3 col = mix(waterBody, reflCol, fresnel);

        // Broken GGX-like sun sparkle glitter trail
        vec3 H = normalize(uSunDir + V);
        float NdotH = max(dot(N, H), 0.0);
        float specTight = pow(max(0.0, NdotH), mix(360.0, 75.0, localRough)) * (2.6 - localRough * 1.3);
        float specWide = pow(max(0.0, NdotH), 28.0) * 0.28;
        col += uSunColor * (specTight + specWide) * dayLit;

        // Silvery moonlight glitter ribbon across calm glacier lake on clear nights
        float moonLit = smoothstep(0.03, 0.24, uMoonDir.y) * uNightFactor * (1.0 - uCloudDarkness * 0.78) * cloudShadow;
        if (moonLit > 0.01 && gl_FrontFacing) {
          vec3 HM = normalize(normalize(uMoonDir) + V);
          float mDotH = max(dot(N, HM), 0.0);
          float moonTight = pow(max(0.0, mDotH), mix(240.0, 48.0, localRough)) * (0.95 - localRough * 0.45);
          float moonWide = pow(max(0.0, mDotH), 20.0) * 0.14;
          col += vec3(0.68, 0.80, 0.96) * (moonTight + moonWide) * moonLit;
        }

        // Warm wave-stretched brass hurricane lantern reflection column across the lake at dusk/night
        if (uLanternIntensity > 0.01 && gl_FrontFacing) {
          vec3 toLantern = uLanternPos - vWorldPos;
          float lDist = length(toLantern);
          vec3 L = toLantern / max(0.05, lDist);
          vec3 HL = normalize(L + V);
          // Slightly anisotropically stretched normal tilts mirror reflection vertically into a shimmering pillar
          vec3 Ncol = normalize(vec3(N.x * 1.45, 1.0, N.z * 0.72));
          float specL = pow(max(0.0, dot(Ncol, HL)), mix(140.0, 32.0, localRough));
          float glowL = pow(max(0.0, dot(N, HL)), 14.0) * 0.16;
          float atten = 1.0 / (1.0 + lDist * lDist * 0.0042);
          col += vec3(1.0, 0.54, 0.16) * (specL * 2.8 + glowL) * atten * uLanternIntensity;
        }

        // Distant warm amber reflection shimmer from the North-Shore Nordic Refuge Cabin windows
        if (uCabinGlow > 0.01 && gl_FrontFacing) {
          vec3 toCab = uCabinPos - vWorldPos;
          float cDist = length(toCab);
          vec3 LC = toCab / max(0.05, cDist);
          vec3 HC = normalize(LC + V);
          vec3 NcolC = normalize(vec3(N.x * 1.5, 1.0, N.z * 0.68));
          float specC = pow(max(0.0, dot(NcolC, HC)), mix(110.0, 26.0, localRough));
          float glowC = pow(max(0.0, dot(N, HC)), 12.0) * 0.14;
          float attenC = 1.0 / (1.0 + cDist * cDist * 0.0014);
          col += vec3(1.0, 0.62, 0.22) * (specC * 2.2 + glowC) * attenC * uCabinGlow;
        }

        // Restrained organic shoreline foam & stream-inlet foam
        float shoreNoise = cNoise(vWorldPos.xz * 1.4 + vec2(uTime * 0.35, -uTime * 0.25));
        float shoreWave = sin(depth * 14.0 - uTime * 2.6 + shoreNoise * 4.0) * 0.5 + 0.5;
        float shoreFoam = (1.0 - smoothstep(0.04, 0.52 + uWindSpeed * 0.22, depth)) * smoothstep(0.45, 0.85, shoreWave * shoreNoise + 0.25);
        float totalFoam = clamp(shoreFoam * (0.42 + uWindSpeed * 0.28) + rippleFoam, 0.0, 0.85);
        vec3 foamCol = mix(vec3(0.84, 0.89, 0.92), uSunColor * 0.95, 0.25) * (0.28 + 0.72 * (1.0 - uNightFactor * 0.82)) * (0.65 + 0.35 * cloudShadow);
        col = mix(col, foamCol, totalFoam);

        // Translucent Winter Shoreline Rim Ice / Frost Shelf along shallow glacial water edges
        float iceMask = 0.0;
        if (uSeasonWinter > 0.05 && gl_FrontFacing) {
          float iceNoise = cFbm(vWorldPos.xz * 0.18 + vec2(3.1, -1.7));
          float iceCrack = cNoise(vWorldPos.xz * 1.65);
          float iceEdge = 0.75 + iceNoise * 1.15;
          iceMask = (1.0 - smoothstep(iceEdge * 0.55, iceEdge, depth)) * smoothstep(0.18, 0.72, uSeasonWinter);
          vec3 iceBase = mix(vec3(0.62, 0.76, 0.86), vec3(0.88, 0.93, 0.97), smoothstep(0.3, 0.82, iceCrack));
          iceBase *= (0.26 + 0.74 * (1.0 - uNightFactor * 0.78)) * (0.65 + 0.35 * cloudShadow);
          float iceSheen = pow(max(0.0, NdotH), 64.0) * 0.85 * dayLit;
          col = mix(col, iceBase + uSunColor * iceSheen, iceMask * 0.82);
        }

        // Atmospheric distance fog
        float fogAmt = clamp(1.0 - exp(-pow(max(0.0, dist * uFogDensity * 0.95), 1.38)), 0.0, 0.94);
        col = mix(col, uFogColor, fogAmt);

        // Soft shoreline alpha feathering (prevents hard intersection seam)
        float alpha = gl_FrontFacing ? smoothstep(0.01, 0.36, depth) : 0.76;
        alpha = clamp(max(max(alpha, totalFoam * 0.85), iceMask * 0.92), 0.0, 0.985);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WORLD.WATER_LEVEL;
  waterMesh.renderOrder = 2;
  scene.add(waterMesh);

  function addRipple(x, z, strength = 0.75, time = uniforms.uTime.value) {
    ripples[rippleCursor].set(x, z, time, strength);
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
    lastRippleTime = time;
    uniforms.uHasActiveRipples.value = 1;
  }

  function setSize(w, h, reflScale = 0.38) {
    const rw = Math.max(128, Math.floor(w * reflScale));
    const rh = Math.max(128, Math.floor(h * reflScale));
    reflectionRT.setSize(rw, rh);
  }

  let reflFrameCounter = 0;

  // Render half-res mirrored scene with oblique near-plane clipping (supports alternate-frame skip on low tier)
  function renderReflection(mainCamera, hideList = [], skipFrames = 1) {
    if (mainCamera.position.y <= WORLD.WATER_LEVEL + 0.05) return;
    reflFrameCounter++;
    if (skipFrames > 1 && (reflFrameCounter % skipFrames) !== 0) return;

    reflectCam.copy(mainCamera);
    reflectCam.position.y = 2 * WORLD.WATER_LEVEL - mainCamera.position.y;

    mainCamera.getWorldDirection(tmpTarget);
    tmpTarget.y = -tmpTarget.y;
    tmpTarget.add(reflectCam.position);

    tmpUp.set(0, 1, 0).applyQuaternion(mainCamera.quaternion);
    tmpUp.y = -tmpUp.y;
    reflectCam.up.copy(tmpUp);
    reflectCam.lookAt(tmpTarget);
    reflectCam.updateMatrixWorld();
    reflectCam.updateProjectionMatrix();

    // Texture projection matrix for screen-space reflection lookup
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(reflectCam.projectionMatrix);
    textureMatrix.multiply(reflectCam.matrixWorldInverse);

    // Oblique near-plane clipping so underwater geometry never pokes into the reflection
    viewPlane.copy(clipPlane).applyMatrix4(reflectCam.matrixWorldInverse);
    clipVec.set(viewPlane.normal.x, viewPlane.normal.y, viewPlane.normal.z, viewPlane.constant);
    const proj = reflectCam.projectionMatrix;
    qVec.x = (Math.sign(clipVec.x) + proj.elements[8]) / proj.elements[0];
    qVec.y = (Math.sign(clipVec.y) + proj.elements[9]) / proj.elements[5];
    qVec.z = -1.0;
    qVec.w = (1.0 + proj.elements[10]) / proj.elements[14];
    clipVec.multiplyScalar(2.0 / clipVec.dot(qVec));
    proj.elements[2] = clipVec.x;
    proj.elements[6] = clipVec.y;
    proj.elements[10] = clipVec.z + 1.0;
    proj.elements[14] = clipVec.w;

    waterMesh.visible = false;
    for (let i = 0; i < hideList.length; i++) {
      prevVis[i] = hideList[i].visible;
      hideList[i].visible = false;
    }

    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(reflectionRT);
    renderer.clear();
    renderer.render(scene, reflectCam);
    renderer.setRenderTarget(prevRT);

    waterMesh.visible = true;
    for (let i = 0; i < hideList.length; i++) {
      hideList[i].visible = prevVis[i];
    }
  }

  function update(elapsed, skyState, weatherState, lanternState, seasonState = null, cabinState = null) {
    uniforms.uTime.value = elapsed;
    uniforms.uWindSpeed.value = weatherState.effectiveWind;
    uniforms.uCloudCover.value = weatherState.cloudCover;
    uniforms.uCloudDarkness.value = weatherState.cloudDarkness;
    uniforms.uSunDir.value.copy(skyState.sunDir);
    uniforms.uMoonDir.value.copy(skyState.moonDir);
    uniforms.uSunColor.value.copy(skyState.sunColor);
    uniforms.uSkyHorizon.value.copy(skyState.horizonColor);
    uniforms.uSkyZenith.value.copy(skyState.zenithColor);
    uniforms.uFogColor.value.copy(skyState.fogColor);
    uniforms.uFogDensity.value = 0.0021 * weatherState.fogMult;
    uniforms.uNightFactor.value = skyState.nightFactor;
    if (lanternState) {
      uniforms.uLanternPos.value.copy(lanternState.pos);
      uniforms.uLanternIntensity.value = lanternState.intensity;
    }
    if (cabinState) {
      uniforms.uCabinPos.value.copy(cabinState.windowPos);
      uniforms.uCabinGlow.value = cabinState.glow;
    }
    uniforms.uAuroraGlow.value = skyState.auroraStrength || 0.0;
    uniforms.uSeasonWinter.value = seasonState ? seasonState.winter : 0.0;
    uniforms.uHasActiveRipples.value = (elapsed - lastRippleTime < 4.6) ? 1 : 0;
  }

  return {
    waterMesh,
    addRipple,
    setSize,
    renderReflection,
    update,
  };
}
