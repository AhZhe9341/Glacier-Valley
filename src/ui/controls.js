import { WEATHER_PRESETS, VIEWPOINTS, QUALITY_TIERS, SEASON_PRESETS } from '../config.js';

export function formatHour(h) {
  const hh = Math.floor(((h % 24) + 24) % 24);
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function createUIControls(appState, handlers) {
  const titleCover = document.getElementById('title-cover');
  const enterValleyBtn = document.getElementById('btn-enter-valley');
  const hintsBar = document.getElementById('hints-bar');
  const panelWrap = document.getElementById('panel-wrap');
  const panelHeader = document.getElementById('panel-header');
  const timeSlider = document.getElementById('time-slider');
  const timeVal = document.getElementById('time-val');
  const cycleBtn = document.getElementById('btn-cycle');
  const windSlider = document.getElementById('wind-slider');
  const windVal = document.getElementById('wind-val');
  const weatherWrap = document.getElementById('weather-btns');
  const seasonWrap = document.getElementById('season-btns');
  const auroraBtn = document.getElementById('btn-aurora');
  const auroraNightBtn = document.getElementById('btn-aurora-night');
  const qualityWrap = document.getElementById('quality-btns');
  const qualityModeVal = document.getElementById('quality-mode-val');
  const viewpointWrap = document.getElementById('viewpoint-btns');
  const audioBtn = document.getElementById('btn-audio');
  const volumeSlider = document.getElementById('volume-slider');
  const tourBtn = document.getElementById('btn-tour');
  const modeBtn = document.getElementById('btn-mode');
  const boatBtn = document.getElementById('btn-boat');
  const photoBtn = document.getElementById('btn-photo');
  const shareBtn = document.getElementById('btn-share');
  const actionPrompt = document.getElementById('action-prompt');
  const toastMsg = document.getElementById('toast-msg');
  const touchControls = document.getElementById('touch-controls');
  const joyBase = document.getElementById('joy-base');
  const joyKnob = document.getElementById('joy-knob');
  const touchBoatBtn = document.getElementById('touch-boat-btn');
  const touchJumpBtn = document.getElementById('touch-jump-btn');
  const telemetryFps = document.getElementById('tel-fps');
  const telemetryScale = document.getElementById('tel-scale');
  const telemetryWorker = document.getElementById('tel-worker');
  const thunderBadge = document.getElementById('thunder-badge');

  const landmarkCard = document.getElementById('landmark-card');
  const landmarkTitle = document.getElementById('landmark-title');
  const landmarkText = document.getElementById('landmark-text');

  // Photo Mode elements
  const photoBar = document.getElementById('photo-bar');
  const photoGrid = document.getElementById('photo-grid');
  const fovSlider = document.getElementById('fov-slider');
  const fovVal = document.getElementById('fov-val');
  const evSlider = document.getElementById('ev-slider');
  const evVal = document.getElementById('ev-val');
  const dofSlider = document.getElementById('dof-slider');
  const dofVal = document.getElementById('dof-val');
  const focusSlider = document.getElementById('focus-slider');
  const focusVal = document.getElementById('focus-val');
  const letterboxBtn = document.getElementById('btn-letterbox');
  const gridToggleBtn = document.getElementById('btn-grid');
  const sharePhotoBtn = document.getElementById('btn-share-photo');
  const exportBtn = document.getElementById('btn-export');
  const exitPhotoBtn = document.getElementById('btn-exit-photo');


  function setPressed(btn, active) {
    if (!btn) return;
    const on = !!active;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function syncPanelExpanded() {
    const expanded = !panelWrap.classList.contains('collapsed');
    panelHeader.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  }

  let hintsTimer = null;
  let hintsDismissedOnWalk = false;

  function revealHintsTemporary(durationMs = 9000) {
    if (!hintsBar) return;
    hintsBar.classList.add('visible');
    if (hintsTimer) window.clearTimeout(hintsTimer);
    hintsTimer = window.setTimeout(() => {
      hintsBar.classList.remove('visible');
    }, durationMs);
  }

  function triggerEnterValley() {
    if (!appState.coverActive) return;
    const started = handlers.onEnterValley ? handlers.onEnterValley() : true;
    if (!started) return;
    appState.coverActive = false;
    appState.coverTransitioning = true;
    if (titleCover) titleCover.classList.add('hidden');
    if (enterValleyBtn) enterValleyBtn.blur();
  }

  function completeCoverEntry() {
    appState.coverActive = false;
    appState.coverTransitioning = false;
    document.body.classList.remove('cover-active');
    if (titleCover) titleCover.classList.add('hidden');
    hintsDismissedOnWalk = false;
    revealHintsTemporary(9000);
  }

  if (appState.coverActive) {
    document.body.classList.add('cover-active');
  } else {
    document.body.classList.remove('cover-active');
    if (titleCover) titleCover.classList.add('hidden');
    revealHintsTemporary(7500);
  }

  if (enterValleyBtn) {
    enterValleyBtn.addEventListener('click', triggerEnterValley);
  }

  function focusCoverButton() {
    if (appState.coverActive && enterValleyBtn) {
      enterValleyBtn.focus({ preventScroll: true });
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!toastMsg) return;
    toastMsg.textContent = msg;
    toastMsg.classList.add('visible');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastMsg.classList.remove('visible'), 2600);
  }

  // Mobile / Touch device detection: auto-collapse panel & show translucent virtual joystick
  const isTouchDevice =
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    window.innerWidth <= 820;
  if (isTouchDevice) {
    panelWrap.classList.add('collapsed');
    touchControls.classList.add('active');
  }
  syncPanelExpanded();

  let joyPointerId = null;
  const maxJoyRadius = 38;
  function updateJoystick(clientX, clientY) {
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxJoyRadius) {
      dx = (dx / dist) * maxJoyRadius;
      dy = (dy / dist) * maxJoyRadius;
    }
    joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    // Screen up (-dy) -> forward (+mz), screen right (+dx) -> right (+mx)
    handlers.onVirtualMove(dx / maxJoyRadius, -dy / maxJoyRadius);
  }
  function resetJoystick() {
    joyPointerId = null;
    joyKnob.style.transform = 'translate(0px, 0px)';
    handlers.onVirtualMove(0, 0);
  }
  joyBase.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    joyPointerId = e.pointerId;
    if (joyBase.setPointerCapture) joyBase.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  });
  joyBase.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  });
  joyBase.addEventListener('pointerup', (e) => {
    if (e.pointerId !== joyPointerId) return;
    resetJoystick();
  });
  joyBase.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== joyPointerId) return;
    resetJoystick();
  });

  touchBoatBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onBoatToggle(true);
    syncTourAndMode();
  });
  touchJumpBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers.onVirtualJump();
  });

  // Postcard URL sharing (main panel + photo mode)
  async function handleCopyPostcard() {
    const copied = await handlers.onCopyPostcard();
    showToast(copied ? '已复制当前视角明信片链接' : '地址栏已更新为当前视角链接');
  }
  shareBtn.addEventListener('click', handleCopyPostcard);
  sharePhotoBtn.addEventListener('click', handleCopyPostcard);

  // Sync Photo Mode initial DoF / Focus / Letterbox / EV values (supports URL postcard boot!)
  dofSlider.value = String(appState.dofStrength);
  dofVal.textContent = `${Math.round(appState.dofStrength * 100)}%`;
  focusSlider.value = String(Math.round(appState.focusDist));
  focusVal.textContent = `${Math.round(appState.focusDist)}m`;
  setPressed(letterboxBtn, appState.letterbox);
  const initEvVal = Math.log2(Math.max(0.25, appState.exposure));
  evSlider.value = initEvVal.toFixed(1);
  evVal.textContent = `${initEvVal >= 0 ? '+' : ''}${initEvVal.toFixed(1)}`;

  dofSlider.addEventListener('input', () => {
    const v = parseFloat(dofSlider.value);
    dofVal.textContent = `${Math.round(v * 100)}%`;
    handlers.onDofChange(v);
  });
  focusSlider.addEventListener('input', () => {
    const v = parseFloat(focusSlider.value);
    focusVal.textContent = `${Math.round(v)}m`;
    handlers.onFocusDistChange(v);
  });
  letterboxBtn.addEventListener('click', () => {
    appState.letterbox = !appState.letterbox;
    setPressed(letterboxBtn, appState.letterbox);
    handlers.onLetterboxToggle(appState.letterbox);
  });

  // Collapse toggle
  panelHeader.addEventListener('click', () => {
    panelWrap.classList.toggle('collapsed');
    syncPanelExpanded();
  });

  // Time slider & auto-cycle
  timeSlider.value = String(appState.timeOfDay);
  timeVal.textContent = formatHour(appState.timeOfDay);
  timeSlider.addEventListener('input', () => {
    appState.timeOfDay = parseFloat(timeSlider.value);
    timeVal.textContent = formatHour(appState.timeOfDay);
  });

  cycleBtn.addEventListener('click', () => {
    appState.autoCycle = !appState.autoCycle;
    setPressed(cycleBtn, appState.autoCycle);
    cycleBtn.textContent = appState.autoCycle ? '昼夜循环: 开' : '昼夜循环: 关';
  });

  // Wind speed
  windSlider.value = String(appState.windSpeed);
  windVal.textContent = `${Math.round(appState.windSpeed * 100)}%`;
  windSlider.addEventListener('input', () => {
    appState.windSpeed = parseFloat(windSlider.value);
    windVal.textContent = `${Math.round(appState.windSpeed * 100)}%`;
  });

  // Weather buttons (5 presets: Clear / Mist / Rain / Storm / Snow)
  const weatherButtons = new Map();
  for (const preset of Object.values(WEATHER_PRESETS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn';
    setPressed(btn, preset.id === appState.weatherId);
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      appState.weatherId = preset.id;
      for (const [id, b] of weatherButtons) setPressed(b, id === preset.id);
      handlers.onWeatherChange(preset.id);
    });
    weatherWrap.appendChild(btn);
    weatherButtons.set(preset.id, btn);
  }



  // Season presets (Summer / Autumn / Winter)
  const seasonButtons = new Map();
  function syncSeasonButtons() {
    for (const [id, b] of seasonButtons) setPressed(b, id === appState.seasonId);
  }
  for (const preset of Object.values(SEASON_PRESETS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn';
    setPressed(btn, preset.id === appState.seasonId);
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      appState.seasonId = preset.id;
      syncSeasonButtons();
      handlers.onSeasonChange(preset.id);
    });
    seasonWrap.appendChild(btn);
    seasonButtons.set(preset.id, btn);
  }

  // Nordic Aurora toggle & 1-click Aurora Night shortcut
  function syncAuroraBtn() {
    setPressed(auroraBtn, appState.auroraEnabled);
    auroraBtn.textContent = appState.auroraEnabled ? '极光夜空: 开' : '极光夜空: 关';
  }
  auroraBtn.addEventListener('click', () => {
    appState.auroraEnabled = !appState.auroraEnabled;
    syncAuroraBtn();
    handlers.onAuroraToggle(appState.auroraEnabled);
  });
  auroraNightBtn.addEventListener('click', () => {
    handlers.onJumpAuroraNight();
    timeSlider.value = String(appState.timeOfDay);
    timeVal.textContent = formatHour(appState.timeOfDay);
    setPressed(cycleBtn, appState.autoCycle);
    cycleBtn.textContent = appState.autoCycle ? '昼夜循环: 开' : '昼夜循环: 关';
    for (const [id, b] of weatherButtons) setPressed(b, id === appState.weatherId);
    syncSeasonButtons();
    syncAuroraBtn();
    syncTourAndMode();
  });
  syncAuroraBtn();

  // 3-Tier Adaptive Quality buttons (Auto / Low / Medium / High — stateless)
  const qualityButtons = new Map();
  const qItems = [
    { id: 'auto', label: '自动' },
    { id: 'low', label: QUALITY_TIERS.low.label },
    { id: 'medium', label: QUALITY_TIERS.medium.label },
    { id: 'high', label: QUALITY_TIERS.high.label },
  ];
  function syncQualityButtons() {
    const activeId = appState.autoQuality ? 'auto' : appState.qualityTier;
    for (const [id, b] of qualityButtons) setPressed(b, id === activeId);
    qualityModeVal.textContent = appState.autoQuality
      ? `自动(${QUALITY_TIERS[appState.qualityTier].label})`
      : `手动(${QUALITY_TIERS[appState.qualityTier].label})`;
  }
  for (const item of qItems) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn';
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      if (item.id === 'auto') {
        appState.autoQuality = true;
        handlers.onQualityChange({ auto: true, tier: appState.qualityTier });
      } else {
        appState.autoQuality = false;
        appState.qualityTier = item.id;
        handlers.onQualityChange({ auto: false, tier: item.id });
      }
      syncQualityButtons();
    });
    qualityWrap.appendChild(btn);
    qualityButtons.set(item.id, btn);
  }
  syncQualityButtons();

  // Viewpoints
  for (const vp of VIEWPOINTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn';
    btn.textContent = vp.label;
    btn.addEventListener('click', () => {
      handlers.onTeleport(vp.id);
      syncTourAndMode();
    });
    viewpointWrap.appendChild(btn);
  }

  // Audio controls
  audioBtn.addEventListener('click', () => {
    appState.audioEnabled = !appState.audioEnabled;
    setPressed(audioBtn, appState.audioEnabled);
    audioBtn.textContent = appState.audioEnabled ? 'HRTF 3D: 开' : 'HRTF 3D: 静音';
    handlers.onAudioToggle(appState.audioEnabled);
  });
  volumeSlider.value = String(appState.volume);
  volumeSlider.addEventListener('input', () => {
    appState.volume = parseFloat(volumeSlider.value);
    handlers.onVolumeChange(appState.volume);
  });

  // Auto-Tour & Camera Mode
  function syncTourAndMode() {
    setPressed(tourBtn, appState.autoTour);
    tourBtn.textContent = appState.autoTour ? '自动巡游: 开' : '自动巡游: 关';
    setPressed(modeBtn, appState.cameraMode === 'fly');
    modeBtn.textContent = appState.cameraMode === 'fly' ? '视角: 自由航拍' : '视角: 第一人称';
    const inBoat = appState.cameraMode === 'boat';
    setPressed(boatBtn, inBoat);
    boatBtn.textContent = inBoat ? '离船登岸 (F)' : '登舟泛湖 (F)';
    setPressed(touchBoatBtn, inBoat);
    touchBoatBtn.textContent = inBoat ? '离船' : '登舟';
  }

  tourBtn.addEventListener('click', () => {
    appState.autoTour = !appState.autoTour;
    if (appState.autoTour) appState.cameraMode = 'walk';
    handlers.onAutoTourToggle(appState.autoTour);
    syncTourAndMode();
  });

  modeBtn.addEventListener('click', () => {
    appState.autoTour = false;
    appState.cameraMode = appState.cameraMode === 'fly' ? 'walk' : 'fly';
    handlers.onModeChange(appState.cameraMode);
    syncTourAndMode();
  });

  boatBtn.addEventListener('click', () => {
    handlers.onBoatToggle(true);
    syncTourAndMode();
  });

  // Photo Mode (P key or button)
  let showGrid = true;
  function setPhotoModeUI(active) {
    appState.photoMode = active;
    setPressed(photoBtn, active);
    photoBar.classList.toggle('active', active);
    photoGrid.classList.toggle('active', active && showGrid);
    panelWrap.style.display = active ? 'none' : '';
    handlers.onPhotoModeToggle(active);
  }

  photoBtn.addEventListener('click', () => setPhotoModeUI(!appState.photoMode));
  exitPhotoBtn.addEventListener('click', () => setPhotoModeUI(false));
  gridToggleBtn.addEventListener('click', () => {
    showGrid = !showGrid;
    setPressed(gridToggleBtn, showGrid);
    photoGrid.classList.toggle('active', appState.photoMode && showGrid);
  });
  fovSlider.addEventListener('input', () => {
    const fov = parseFloat(fovSlider.value);
    fovVal.textContent = `${Math.round(fov)}°`;
    handlers.onFovChange(fov);
  });
  evSlider.addEventListener('input', () => {
    const ev = parseFloat(evSlider.value);
    evVal.textContent = `${ev >= 0 ? '+' : ''}${ev.toFixed(1)}`;
    handlers.onExposureChange(Math.pow(2, ev));
  });
  exportBtn.addEventListener('click', () => handlers.onExportPng());

  // Global keyboard shortcuts (guarded against browser Ctrl/Cmd/Alt shortcuts, cover state, & focused form inputs)
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

    // On cinematic title cover: Enter or Space smoothly begins the 1.2s camera transition
    if (appState.coverActive) {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        triggerEnterValley();
      }
      return;
    }
    // Lock global hotkeys while 1.2s entry camera glide is in progress
    if (appState.coverTransitioning) return;

    if (e.code === 'Escape' && appState.photoMode) {
      setPhotoModeUI(false);
      return;
    }
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

    // Gently auto-fade initial keybind hint 2.2s after player begins walking/rowing
    if (
      !hintsDismissedOnWalk &&
      (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD' || e.code.startsWith('Arrow'))
    ) {
      hintsDismissedOnWalk = true;
      revealHintsTemporary(2200);
    }

    if (e.code === 'KeyH') {
      const hiddenNow = document.body.classList.toggle('ui-hidden');
      if (!hiddenNow) revealHintsTemporary(6500);
    } else if (e.code === 'KeyV' && !appState.photoMode) {
      appState.autoTour = false;
      appState.cameraMode = appState.cameraMode === 'fly' ? 'walk' : 'fly';
      handlers.onModeChange(appState.cameraMode);
      syncTourAndMode();
    } else if (e.code === 'KeyF' && !appState.photoMode) {
      handlers.onBoatToggle(false);
      syncTourAndMode();
    } else if (e.code === 'KeyP') {
      setPhotoModeUI(!appState.photoMode);
    } else if (e.code === 'KeyM') {
      appState.audioEnabled = !appState.audioEnabled;
      setPressed(audioBtn, appState.audioEnabled);
      audioBtn.textContent = appState.audioEnabled ? 'HRTF 3D: 开' : 'HRTF 3D: 静音';
      handlers.onAudioToggle(appState.audioEnabled);
    }
  });

  function showLandmark(info) {
    if (!info) {
      landmarkCard.classList.remove('visible');
      return;
    }
    landmarkTitle.textContent = info.title;
    landmarkText.textContent = info.text;
    landmarkCard.classList.add('visible');
  }

  function updateTelemetry({ fps, scale, tier, autoQuality, workerSource, thunderText, timeOfDay, autoTour, cameraMode, promptText, fov }) {
    telemetryFps.textContent = `${fps} FPS`;
    telemetryScale.textContent = `${QUALITY_TIERS[tier].label} · ${scale.toFixed(2)}x`;
    if (appState.qualityTier !== tier || appState.autoQuality !== autoQuality) {
      appState.qualityTier = tier;
      appState.autoQuality = autoQuality;
      syncQualityButtons();
    }
    telemetryWorker.textContent = workerSource;
    thunderBadge.textContent = thunderText || '';
    if (appState.autoCycle) {
      timeSlider.value = String(timeOfDay);
      timeVal.textContent = formatHour(timeOfDay);
    }
    if (appState.autoTour !== autoTour || (cameraMode && appState.cameraMode !== cameraMode)) {
      appState.autoTour = autoTour;
      if (cameraMode) appState.cameraMode = cameraMode;
      syncTourAndMode();
    }
    if (promptText && !appState.photoMode) {
      actionPrompt.textContent = promptText;
      actionPrompt.classList.add('visible');
    } else {
      actionPrompt.classList.remove('visible');
    }
    if (appState.photoMode && fov) {
      fovSlider.value = String(Math.round(fov));
      fovVal.textContent = `${Math.round(fov)}°`;
    }
  }

  syncTourAndMode();
  return {
    showLandmark,
    updateTelemetry,
    completeCoverEntry,
    focusCoverButton,
  };
}
