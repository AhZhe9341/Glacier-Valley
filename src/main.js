import * as THREE from 'three';
import { WORLD, QUALITY_TIERS, SEASON_PRESETS, WEATHER_PRESETS } from './config.js';
import { createFrameGovernor } from './core/governor.js';
import { createProceduralTextures } from './core/textures.js';
import { createPostProcess } from './core/postProcess.js';
import { createSkyAndLight } from './env/skyAndLight.js';
import { createWeatherSystem } from './env/weather.js';
import { createAudioEngine } from './env/audio.js';
import { loadTerrainPayload, createTerrainSystem } from './world/terrain.js';
import { createWaterSystem } from './world/water.js';
import { createStreamSystem } from './world/stream.js';
import { createFoliageSystem } from './world/foliage.js';
import { createLandmarksSystem } from './world/landmarks.js';
import { createLakeMistSystem } from './world/mist.js';
import { createTourController } from './world/tour.js';
import { createUIControls } from './ui/controls.js';

async function boot() {
  const canvas = document.getElementById('viewport');
  const loadingScreen = document.getElementById('loading-screen');
  const loadingSub = document.getElementById('loader-sub');
  const contextBanner = document.getElementById('context-banner');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  });
  // Single-pass ACES Filmic is executed inside PostProcessPass on linear HDR buffer
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.15, 760);

  const governor = createFrameGovernor({ initialTier: 'medium', minScale: QUALITY_TIERS.medium.minGovScale, maxScale: 1.0, targetMs: 16.67 });
  const postProcess = createPostProcess(renderer);
  const textures = createProceduralTextures();
  const audio = createAudioEngine();

  // Asynchronous terrain + forest + boulder + Contact AO generation (Worker with Main-thread fallback)
  loadingSub.textContent = '正在后台生成冰川地貌、山涧溪流与生态分布…';
  const { payload, source: workerSource } = await loadTerrainPayload();

  loadingSub.textContent = '正在装配物理光照、湖面倒影与写实针叶林…';
  const sky = createSkyAndLight(scene);
  const weather = createWeatherSystem(scene);
  const terrain = createTerrainSystem(scene, payload);
  const water = createWaterSystem(scene, renderer, terrain.terrainDataTexture);
  const stream = createStreamSystem(scene, terrain.getHeight);
  const foliage = createFoliageSystem(scene, payload, textures);
  const landmarks = createLandmarksSystem(scene, payload, textures, terrain.getHeight);
  const mist = createLakeMistSystem(scene, textures, terrain.terrainDataTexture);

  // Bypass title cover automatically when opening a shared Postcard URL or ?cover=0
  const urlParams = new URLSearchParams(window.location.search);
  const hasPostcardParams = ['x', 'z', 't', 'w', 's', 'm', 'fov', 'ev', 'dof', 'lb'].some((k) => urlParams.has(k));
  const startInCover = !hasPostcardParams && urlParams.get('cover') !== '0';

  const tour = createTourController(camera, canvas, {
    getHeight: terrain.getHeight,
    getSlope: terrain.getSlope,
    getWalkableDeckHeight: landmarks.getWalkableDeckHeight,
    boatControl: landmarks.boatControl,
    resetBoatToPier: landmarks.resetBoatToPier,
    audio,
    water,
    startInCover,
  });

  const appState = {
    timeOfDay: 7.4, // Golden alpine morning with low lake mist & dramatic ridge shadows
    autoCycle: false,
    windSpeed: 0.42,
    weatherId: 'clear',
    audioEnabled: true,
    volume: 0.65,
    autoTour: false,
    cameraMode: 'walk',
    photoMode: false,
    exposure: 1.0,
    qualityTier: 'medium',
    autoQuality: true,
    seasonId: 'summer',
    auroraEnabled: true,
    dofStrength: 0.0,
    focusDist: 24.0,
    letterbox: false,
    coverActive: startInCover,
    coverTransitioning: false,
  };

  // Stateless URL Postcard parameter hydration (zero localStorage!)
  const numParam = (k) => {
    const v = urlParams.get(k);
    if (v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const initTime = numParam('t');
  if (initTime !== null) appState.timeOfDay = ((initTime % 24) + 24) % 24;
  const initW = urlParams.get('w');
  if (initW && WEATHER_PRESETS[initW]) {
    appState.weatherId = initW;
    weather.setWeather(initW);
  }
  const initS = urlParams.get('s');
  if (initS && SEASON_PRESETS[initS]) appState.seasonId = initS;
  if (urlParams.get('au') === '0') appState.auroraEnabled = false;
  const initFov = numParam('fov');
  if (initFov !== null) {
    camera.fov = THREE.MathUtils.clamp(initFov, 22, 85);
    camera.updateProjectionMatrix();
  }
  const initEv = numParam('ev');
  if (initEv !== null) appState.exposure = Math.pow(2, THREE.MathUtils.clamp(initEv, -1.5, 1.5));
  const initDof = numParam('dof');
  if (initDof !== null) appState.dofStrength = THREE.MathUtils.clamp(initDof, 0, 1);
  const initFocus = numParam('fd');
  if (initFocus !== null) appState.focusDist = THREE.MathUtils.clamp(initFocus, 4, 160);
  if (urlParams.get('lb') === '1') appState.letterbox = true;

  const initX = numParam('x');
  const initZ = numParam('z');
  if (initX !== null && initZ !== null) {
    tour.applyCameraPose({
      x: initX,
      y: numParam('y'),
      z: initZ,
      yaw: numParam('yaw'),
      pitch: numParam('pitch'),
      mode: urlParams.get('m') || 'walk',
    });
    appState.cameraMode = tour.state.mode;
  }

  // Smoothly interpolated seasonal state initialized directly to active season (zero per-frame allocations)
  const initSeasonPreset = SEASON_PRESETS[appState.seasonId] || SEASON_PRESETS.summer;
  const seasonCurrent = {
    id: initSeasonPreset.id,
    autumn: initSeasonPreset.autumn,
    winter: initSeasonPreset.winter,
    snowLineDrop: initSeasonPreset.snowLineDrop,
    auroraBoost: initSeasonPreset.auroraBoost,
  };

  function buildPostcardUrl() {
    const q = new URLSearchParams();
    q.set('x', tour.state.pos.x.toFixed(2));
    q.set('y', tour.state.pos.y.toFixed(2));
    q.set('z', tour.state.pos.z.toFixed(2));
    q.set('yaw', tour.state.yaw.toFixed(3));
    q.set('pitch', tour.state.pitch.toFixed(3));
    q.set('m', tour.state.mode);
    q.set('t', appState.timeOfDay.toFixed(2));
    q.set('w', appState.weatherId);
    q.set('s', appState.seasonId);
    if (!appState.auroraEnabled) q.set('au', '0');
    if (Math.round(camera.fov) !== 56) q.set('fov', String(Math.round(camera.fov)));
    const evVal = Math.log2(Math.max(0.25, appState.exposure));
    if (Math.abs(evVal) > 0.05) q.set('ev', evVal.toFixed(1));
    if (appState.dofStrength > 0.02) {
      q.set('dof', appState.dofStrength.toFixed(2));
      q.set('fd', Math.round(appState.focusDist).toString());
    }
    if (appState.letterbox) q.set('lb', '1');
    return `${window.location.origin}${window.location.pathname}?${q.toString()}`;
  }

  function applyQuality(tierId) {
    const cfg = QUALITY_TIERS[tierId] || QUALITY_TIERS.medium;
    appState.qualityTier = cfg.id;
    terrain.setQualityTier(cfg);
    sky.setShadowMapSize(cfg.shadowMapSize);
    postProcess.uniforms.uGodRaySteps.value = cfg.godRaySteps;
    postProcess.uniforms.uBloomEnabled.value = cfg.bloomEnabled;
    applySize(governor.getScale());
  }

  function applySize(scale = governor.getScale()) {
    const cfg = QUALITY_TIERS[appState.qualityTier] || QUALITY_TIERS.medium;
    const basePR = Math.min(window.devicePixelRatio || 1, cfg.maxPixelRatio);
    const pr = Math.max(0.65, basePR * scale);
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    postProcess.uniforms.uCameraNear.value = camera.near;
    postProcess.uniforms.uCameraFar.value = camera.far;
    postProcess.setSize(w * pr, h * pr);
    water.setSize(w * pr, h * pr, cfg.reflectionScale);
  }
  applyQuality('medium');
  window.addEventListener('resize', () => applySize(governor.getScale()));

  // Reusable vectors for Screen-Space God Rays & HRTF 3D Audio (zero per-frame allocs)
  const sunWorldPos = new THREE.Vector3();
  const sunProj = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const streamPos = new THREE.Vector3();
  const lakePos = new THREE.Vector3();
  const eaglePos = new THREE.Vector3();
  const reflectionHideList = [foliage.grassMesh, foliage.dustMesh, foliage.fireflyMesh, mist.mistMesh, landmarks.smokeMesh, weather.rainMesh, weather.snowMesh];

  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    if (contextBanner) contextBanner.classList.add('visible');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    if (contextBanner) contextBanner.classList.remove('visible');
    governor.reset();
    applySize(governor.getScale());
  });

  function renderFrame(forceReflection = false) {
    if (contextLost) return;
    const tierCfg = QUALITY_TIERS[appState.qualityTier] || QUALITY_TIERS.medium;
    const skipFrames = forceReflection ? 1 : (tierCfg.reflSkipFrames || 1);
    // 1. Half-res planar reflection (alternate-frame skip on low tier for Intel Iris Xe)
    water.renderReflection(camera, reflectionHideList, skipFrames);
    // 2. Render full scene into linear HDR target
    renderer.setRenderTarget(postProcess.renderTarget);
    renderer.clear();
    renderer.render(scene, camera);
    // 3. HDR Post-processing (God Rays, Bloom, Underwater Filter, ACES Filmic, Film Grain)
    postProcess.render();
  }

  const ui = createUIControls(appState, {
    onEnterValley: () => tour.enterValley(),
    onWeatherChange: (id) => weather.setWeather(id),
    onSeasonChange: (id) => {
      if (SEASON_PRESETS[id]) {
        appState.seasonId = id;
        seasonCurrent.id = id;
      }
    },
    onAuroraToggle: (en) => {
      appState.auroraEnabled = !!en;
    },
    onJumpAuroraNight: () => {
      appState.autoCycle = false;
      appState.auroraEnabled = true;
      appState.timeOfDay = 23.2;
      appState.weatherId = 'clear';
      weather.setWeather('clear');
      if (appState.seasonId === 'summer') {
        appState.seasonId = 'winter';
        seasonCurrent.id = 'winter';
      }
      tour.teleportTo('pier');
    },
    onQualityChange: ({ auto, tier }) => {
      if (auto) {
        governor.setAutoTier(true);
      } else {
        const cfg = QUALITY_TIERS[tier] || QUALITY_TIERS.medium;
        governor.setTier(cfg.id, { auto: false, nextMinScale: cfg.minGovScale });
        applyQuality(cfg.id);
      }
    },
    onTeleport: (id) => tour.teleportTo(id),
    onAudioToggle: (en) => {
      audio.unlock();
      audio.setEnabled(en);
    },
    onVolumeChange: (v) => audio.setVolume(v),
    onAutoTourToggle: (val) => tour.setAutoTour(val),
    onModeChange: (mode) => tour.setMode(mode),
    onBoatToggle: (forceFromPanel) => {
      tour.toggleBoat(forceFromPanel);
      appState.cameraMode = tour.state.mode;
      appState.autoTour = tour.state.autoTour;
    },
    onPhotoModeToggle: (active) => tour.setPhotoMode(active),
    onFovChange: (fov) => {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    },
    onExposureChange: (exp) => {
      appState.exposure = exp;
    },
    onDofChange: (dof) => {
      appState.dofStrength = dof;
    },
    onFocusDistChange: (fd) => {
      appState.focusDist = fd;
    },
    onLetterboxToggle: (lb) => {
      appState.letterbox = !!lb;
    },
    onVirtualMove: (mx, mz) => tour.setVirtualMove(mx, mz),
    onVirtualJump: () => tour.triggerJump(),
    onCopyPostcard: async () => {
      const shareUrl = buildPostcardUrl();
      try {
        window.history.replaceState(null, '', shareUrl);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          return true;
        }
      } catch {
        // fallback handled by URL bar update
      }
      return false;
    },
    onExportPng: () => {
      // Render synchronously with forced full reflection so PNG is guaranteed crisp
      renderFrame(true);
      const link = document.createElement('a');
      link.download = `glacier-valley-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    },
  });

  let prevTime = performance.now();
  let elapsed = 0;

  // Render initial Frame #0 synchronously (including full planar lake reflection) before lifting loading curtain
  {
    tour.update(0.016, 0, appState.timeOfDay, weather.current, null, null);
    const bootSky = sky.update(
      appState.timeOfDay,
      0,
      camera.position,
      weather.current,
      weather.lightning,
      seasonCurrent,
      appState.auroraEnabled
    );
    const { weather: bootW } = weather.update(0, 0, appState.windSpeed, camera.position, bootSky);
    bootW.totalSnowLineDrop = Math.min(30.5, bootW.snowLineDrop + seasonCurrent.snowLineDrop);
    const { lanternState: bootLantern, cabinState: bootCabin } = landmarks.update(0.016, 0, bootSky, bootW, seasonCurrent);
    terrain.update(0, bootSky, bootW, seasonCurrent);
    water.update(0, bootSky, bootW, bootLantern, seasonCurrent, bootCabin);
    stream.update(0, 0, bootSky, bootW, water, seasonCurrent);
    foliage.update(0.016, 0, camera.position, bootSky, bootW, seasonCurrent, water);
    mist.update(0, appState.timeOfDay, bootSky, bootW);
    renderFrame(true);
  }

  // Dismiss loading curtain smoothly directly into the live breathing cover shot
  requestAnimationFrame(() => {
    loadingScreen.classList.add('hidden');
    ui.focusCoverButton();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      prevTime = performance.now();
      governor.reset();
    }
  });
  let telemetryTimer = 0;
  let eagleCryTimer = 9.0;
  let eagleCursor = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const frameMs = now - prevTime;
    prevTime = now;
    const dt = Math.min(0.05, Math.max(0.001, frameMs / 1000));

    if (!appState.photoMode) {
      elapsed += dt;
      if (appState.autoCycle) {
        appState.timeOfDay = (appState.timeOfDay + dt * 0.24) % 24.0;
      }
    }

    // Smoothly interpolate seasonal atmosphere (~2.2s transition)
    const targetSeason = SEASON_PRESETS[appState.seasonId] || SEASON_PRESETS.summer;
    const sLerp = Math.min(1, dt * 0.65);
    seasonCurrent.autumn += (targetSeason.autumn - seasonCurrent.autumn) * sLerp;
    seasonCurrent.winter += (targetSeason.winter - seasonCurrent.winter) * sLerp;
    seasonCurrent.snowLineDrop += (targetSeason.snowLineDrop - seasonCurrent.snowLineDrop) * sLerp;
    seasonCurrent.auroraBoost += (targetSeason.auroraBoost - seasonCurrent.auroraBoost) * sLerp;

    // Update sky (with Nordic Aurora Borealis), weather, lightning & physically delayed thunder
    const skyState = sky.update(
      appState.timeOfDay,
      elapsed,
      camera.position,
      weather.current,
      weather.lightning,
      seasonCurrent,
      appState.auroraEnabled
    );
    const { weather: wState, lightning: lState } = weather.update(
      appState.photoMode ? 0 : dt,
      elapsed,
      appState.windSpeed,
      camera.position,
      skyState,
      {
        onRainRipple: (rx, rz, str) => water.addRipple(rx, rz, str, elapsed),
        onThunder: (dist, intensity, dir) => audio.playThunder(dist, intensity, dir, camera.position),
      }
    );

    wState.totalSnowLineDrop = Math.min(30.5, wState.snowLineDrop + seasonCurrent.snowLineDrop);

    // Update cinematic cover breathing shot / 1.2s entry glide / first-person hiking / rowing / free-fly
    tour.update(
      dt,
      elapsed,
      appState.timeOfDay,
      wState,
      (info) => ui.showLandmark(info),
      () => ui.completeCoverEntry()
    );

    // Update world systems
    const simDt = appState.photoMode ? 0 : dt;
    const { lanternState, cabinState } = landmarks.update(simDt, elapsed, skyState, wState, seasonCurrent);
    terrain.update(elapsed, skyState, wState, seasonCurrent);
    water.update(elapsed, skyState, wState, lanternState, seasonCurrent, cabinState);
    stream.update(simDt, elapsed, skyState, wState, water, seasonCurrent);
    foliage.update(simDt, elapsed, camera.position, skyState, wState, seasonCurrent, water);
    mist.update(elapsed, appState.timeOfDay, skyState, wState);

    // Underwater detection (triggers blue-green refraction/caustic tint + Web Audio 360Hz lowpass muffling)
    const underwaterDepth = Math.max(0, WORLD.WATER_LEVEL - camera.position.y);
    const underwaterFactor = THREE.MathUtils.smoothstep(underwaterDepth, 0.0, 0.25);

    // Sync camera forward/up vectors once per frame for both HRTF AudioListener and God Rays
    camera.getWorldDirection(camFwd);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

    // Compute nearest lake water edge point (directional shore waves) & nearest stream spline point
    const camH = terrain.getHeight(camera.position.x, camera.position.z);
    const shoreDist = Math.abs(camH - WORLD.WATER_LEVEL) * 3.8;
    const distCenter = Math.hypot(camera.position.x, camera.position.z);
    if (distCenter > 0.01) {
      const lakeR = Math.min(distCenter, 44.0);
      lakePos.set(
        (camera.position.x / distCenter) * lakeR,
        WORLD.WATER_LEVEL,
        (camera.position.z / distCenter) * lakeR
      );
    } else {
      lakePos.set(0, WORLD.WATER_LEVEL, 0);
    }
    const streamDist = stream.getClosestPoint(camera.position.x, camera.position.z, streamPos);

    audio.update(elapsed, {
      windSpeed: wState.effectiveWind,
      altitude: Math.max(0, camera.position.y),
      shoreDist,
      streamDist,
      rainIntensity: wState.rainIntensity,
      underwater: underwaterFactor,
      listenerPos: camera.position,
      listenerForward: camFwd,
      listenerUp: camUp,
      streamPos,
      lakePos,
      cabinPos: cabinState.hearthPos,
      inBoat: tour.state.mode === 'boat',
      boatSpeed: landmarks.boatControl.speed,
      dt: simDt,
    });

    // Periodic daytime 3D HRTF soaring alpine eagle cry from actual overhead eagle coordinates
    if (!appState.photoMode && skyState.dayFactor > 0.35 && wState.rainIntensity < 0.35 && wState.snowIntensity < 0.5) {
      eagleCryTimer -= dt;
      if (eagleCryTimer <= 0) {
        eagleCryTimer = 14.0 + Math.random() * 14.0;
        foliage.getEaglePosition(eagleCursor++, eaglePos);
        audio.playEagleCry(eaglePos);
      }
    }

    // Project Sun position to screen space for God Rays
    sunWorldPos.copy(camera.position).addScaledVector(skyState.sunDir, 400);
    sunProj.copy(sunWorldPos).project(camera);
    const sunDotCam = camFwd.dot(skyState.sunDir);
    const sunVis =
      THREE.MathUtils.smoothstep(sunDotCam, 0.12, 0.55) *
      THREE.MathUtils.smoothstep(skyState.sunElev, -0.04, 0.14) *
      (1.0 - wState.cloudDarkness * 0.78);

    postProcess.uniforms.uSunScreen.value.set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5);
    postProcess.uniforms.uSunVisible.value = sunVis;
    postProcess.uniforms.uSunColor.value.copy(skyState.sunColor);
    postProcess.uniforms.uGodRayStrength.value = 0.22 + skyState.twilight * 0.34;
    postProcess.uniforms.uExposure.value = appState.exposure;
    postProcess.uniforms.uTime.value = elapsed;
    postProcess.uniforms.uUnderwater.value = underwaterFactor;
    postProcess.uniforms.uUnderwaterDepth.value = underwaterDepth;
    postProcess.uniforms.uLightningFlash.value = lState.flash;
    postProcess.uniforms.uDofStrength.value = appState.photoMode ? appState.dofStrength : 0.0;
    postProcess.uniforms.uFocusDist.value = appState.focusDist;
    postProcess.uniforms.uLetterbox.value = appState.letterbox ? 1.0 : 0.0;

    renderFrame(false);

    // Dynamic Frame-time Governor
    governor.sample(frameMs, {
      onScaleChange: (newScale) => applySize(newScale),
      onTierChange: (newTier) => applyQuality(newTier),
    });

    telemetryTimer += dt;
    if (telemetryTimer >= 0.25) {
      telemetryTimer = 0;
      ui.updateTelemetry({
        fps: governor.getFps(),
        scale: governor.getScale(),
        tier: governor.getTier(),
        autoQuality: governor.isAutoTier(),
        workerSource,
        thunderText: lState.lastThunderText,
        timeOfDay: appState.timeOfDay,
        autoTour: tour.state.autoTour,
        cameraMode: tour.state.mode,
        promptText: tour.state.promptText,
        fov: camera.fov,
      });
    }
  }

  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error('Failed to boot Glacier Valley:', err);
  const sub = document.getElementById('loader-sub');
  if (sub) sub.textContent = `初始化失败: ${err.message}`;
});
