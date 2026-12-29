import * as THREE from 'three';
import { WORLD, PIER, CABIN, COVER_SHOT, LANDMARKS, TOUR_CONTROL_POINTS, VIEWPOINTS } from '../config.js';

export function createTourController(camera, domElement, { getHeight, getSlope, getWalkableDeckHeight, boatControl, resetBoatToPier, audio, water, startInCover = true }) {
  const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const startDeckY = getWalkableDeckHeight(VIEWPOINTS[0].pos[0], VIEWPOINTS[0].pos[2]);
  const startGroundY = startDeckY !== null ? startDeckY : Math.max(WORLD.WATER_LEVEL - 0.65, getHeight(VIEWPOINTS[0].pos[0], VIEWPOINTS[0].pos[2]));
  const initialStandY = startGroundY + 1.68;

  const state = {
    mode: 'walk', // 'walk' | 'fly' | 'boat'
    introPhase: startInCover ? 'cover' : 'active', // 'cover' | 'entering' | 'active'
    introProgress: 0,
    autoTour: false,
    photoMode: false,
    yaw: VIEWPOINTS[0].yaw,
    pitch: VIEWPOINTS[0].pitch,
    pos: new THREE.Vector3(VIEWPOINTS[0].pos[0], initialStandY, VIEWPOINTS[0].pos[2]),
    velY: 0,
    onGround: true,
    onPier: true,
    stepPhase: 0,
    wadeRippleTimer: 0,
    wakeRippleTimer: 0,
    boatCreakTimer: 5.5,
    lastStrokeCount: 0,
    promptText: '',
    tourT: 0.04,
    activeLandmark: null,
    landmarkTimer: 0,
  };

  // Closed-loop CatmullRomCurve3 around the alpine lake & pier
  const tourPts = TOUR_CONTROL_POINTS.map(([x, z]) => {
    const deck = getWalkableDeckHeight(x, z);
    const y = deck !== null ? deck : Math.max(WORLD.WATER_LEVEL + 0.4, getHeight(x, z));
    return new THREE.Vector3(x, y, z);
  });
  const tourCurve = new THREE.CatmullRomCurve3(tourPts, true, 'catmullrom', 0.45);

  const keys = new Set();
  let virtualMoveX = 0;
  let virtualMoveZ = 0;
  let virtualJumpQueued = false;
  let dragging = false;
  let activePointerId = null;
  let lastX = 0;
  let lastY = 0;
  let dragDistance = 0;

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveVec = new THREE.Vector3();
  const tourPos = new THREE.Vector3();
  const tourAhead = new THREE.Vector3();
  const coverLivePos = new THREE.Vector3(...COVER_SHOT.pos);
  const introFromPos = new THREE.Vector3(...COVER_SHOT.pos);
  let coverLiveYaw = COVER_SHOT.yaw;
  let coverLivePitch = COVER_SHOT.pitch;
  let introFromYaw = COVER_SHOT.yaw;
  let introFromPitch = COVER_SHOT.pitch;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function classifySurface(x, z, terrainH, deckY, snowLineDrop) {
    if (deckY !== null) return 'wood';
    if (terrainH < WORLD.WATER_LEVEL + 0.05) return 'water';
    if (terrainH > 27.0 - snowLineDrop) return 'snow';
    const slope = getSlope(x, z);
    if (slope > 0.42 || terrainH > 21.0) return 'rock';
    if (terrainH < 1.65) return 'gravel';
    return 'grass';
  }


  function isBoatHullClear(cx, cz, yaw) {
    // Keep away from outer map border & pier footprint
    const lim = WORLD.HALF_SIZE - 24;
    if (Math.abs(cx) > lim || Math.abs(cz) > lim) return false;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    // Test center, bow (-Z), and stern (+Z)
    for (const s of [-1.75, 0.0, 1.75]) {
      const px = cx + sinY * s;
      const pz = cz + cosY * s;
      // Pier collision box
      if (Math.abs(px - PIER.x) < 2.15 && pz > PIER.zEnd - 1.15 && pz < PIER.rampEndZ + 0.5) {
        return false;
      }
      // Require sufficient glacier water depth so hull never grounds onto dry land
      if (getHeight(px, pz) > WORLD.WATER_LEVEL - 0.55) {
        return false;
      }
    }
    return true;
  }

  function findNearbyDryShore(cx, cz) {
    // Search 16 radial directions at 3.4m and 5.2m for a gentle dry landing bank
    for (const dist of [3.4, 5.2]) {
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const tx = cx + Math.cos(ang) * dist;
        const tz = cz + Math.sin(ang) * dist;
        const h = getHeight(tx, tz);
        if (h >= 0.12 && h < 4.2 && getSlope(tx, tz) < 0.72) {
          return { x: tx, y: h, z: tz };
        }
      }
    }
    return null;
  }

  function boardBoat() {
    if (!boatControl) return false;
    audio.unlock();
    state.autoTour = false;
    state.mode = 'boat';
    boatControl.boarded = true;
    boatControl.moored = false;
    boatControl.speed = 0;
    boatControl.steer = 0;
    state.lastStrokeCount = Math.floor(boatControl.strokePhase / (Math.PI * 2));
    // Face forward over the wooden bow across the glacier lake
    state.yaw = boatControl.yaw;
    state.pitch = -0.04;
    state.velY = 0;
    audio.playFootstep('wood', false, false);
    audio.playBoatCreak();
    return true;
  }

  function disembarkBoat() {
    if (!boatControl || state.mode !== 'boat') return false;
    boatControl.boarded = false;
    boatControl.speed = 0;
    boatControl.steer = 0;
    state.mode = 'walk';
    state.velY = 0;
    state.onGround = true;

    const distPier = Math.hypot(boatControl.x - PIER.x, boatControl.z - 38.4);
    if (distPier < 11.5) {
      // Dock cleanly beside south pier & step onto weathered planks
      if (resetBoatToPier) resetBoatToPier();
      state.pos.set(PIER.x, PIER.deckY + 1.68, 39.2);
      audio.playFootstep('wood', false, true);
      return true;
    }

    const drySpot = findNearbyDryShore(boatControl.x, boatControl.z);
    if (drySpot) {
      // Step onto nearest lake shore & leave rowboat floating gently off that bank
      state.pos.set(drySpot.x, drySpot.y + 1.68, drySpot.z);
      audio.playFootstep('gravel', false, true);
      return true;
    }

    // Out in deep mid-lake: return cleanly to south pier mooring so player is never stranded
    if (resetBoatToPier) resetBoatToPier();
    state.pos.set(PIER.x, PIER.deckY + 1.68, 39.2);
    state.yaw = 0.12;
    state.pitch = -0.04;
    audio.playFootstep('wood', false, true);
    return true;
  }

  function toggleBoat(forceFromPanel = false) {
    if (!boatControl) return false;
    if (state.mode === 'boat') {
      return disembarkBoat();
    }
    const distBoat = Math.hypot(state.pos.x - boatControl.x, state.pos.z - boatControl.z);
    if (forceFromPanel || distBoat < 8.5) {
      return boardBoat();
    }
    return false;
  }



  function enterValley() {
    if (state.introPhase !== 'cover') return false;
    audio.unlock();
    keys.clear();
    virtualMoveX = 0;
    virtualMoveZ = 0;
    virtualJumpQueued = false;
    dragging = false;
    activePointerId = null;

    if (reducedMotionQuery && reducedMotionQuery.matches) {
      state.introPhase = 'entering';
      state.introProgress = 0.92;
    } else {
      state.introPhase = 'entering';
      state.introProgress = 0.0;
    }
    introFromPos.copy(coverLivePos);
    introFromYaw = coverLiveYaw;
    introFromPitch = coverLivePitch;
    return true;
  }

  function skipCover() {
    state.introPhase = 'active';
    state.introProgress = 1.0;
  }

  function setVirtualMove(mx, mz) {
    virtualMoveX = THREE.MathUtils.clamp(mx, -1, 1);
    virtualMoveZ = THREE.MathUtils.clamp(mz, -1, 1);
    if ((Math.abs(virtualMoveX) > 0.08 || Math.abs(virtualMoveZ) > 0.08) && state.autoTour) {
      state.autoTour = false;
    }
  }

  function triggerJump() {
    audio.unlock();
    virtualJumpQueued = true;
  }

  function applyCameraPose({ x, y, z, yaw, pitch, mode } = {}) {
    state.introPhase = 'active';
    state.introProgress = 1.0;
    state.autoTour = false;
    if (mode === 'boat' && boatControl) {
      boatControl.boarded = true;
      boatControl.moored = false;
      if (Number.isFinite(x) && Number.isFinite(z)) {
        boatControl.x = THREE.MathUtils.clamp(x, -(WORLD.HALF_SIZE - 24), WORLD.HALF_SIZE - 24);
        boatControl.z = THREE.MathUtils.clamp(z, -(WORLD.HALF_SIZE - 24), WORLD.HALF_SIZE - 24);
      }
      if (Number.isFinite(yaw)) boatControl.yaw = yaw;
      state.mode = 'boat';
    } else {
      if (boatControl) {
        boatControl.boarded = false;
        boatControl.speed = 0;
        boatControl.steer = 0;
      }
      state.mode = mode === 'fly' ? 'fly' : 'walk';
    }
    const lim = WORLD.HALF_SIZE - 16;
    if (Number.isFinite(x)) state.pos.x = THREE.MathUtils.clamp(x, -lim, lim);
    if (Number.isFinite(z)) state.pos.z = THREE.MathUtils.clamp(z, -lim, lim);
    if (Number.isFinite(y)) {
      state.pos.y = THREE.MathUtils.clamp(y, -10, 145);
    } else if (state.mode === 'walk') {
      const deckY = getWalkableDeckHeight(state.pos.x, state.pos.z);
      const gy = deckY !== null ? deckY : Math.max(WORLD.WATER_LEVEL - 0.65, getHeight(state.pos.x, state.pos.z));
      state.pos.y = gy + 1.68;
    }
    if (Number.isFinite(yaw)) state.yaw = yaw;
    if (Number.isFinite(pitch)) state.pitch = THREE.MathUtils.clamp(pitch, -1.35, 1.35);
    state.velY = 0;
  }

  function teleportTo(viewpointId) {
    const vp = VIEWPOINTS.find((v) => v.id === viewpointId);
    if (!vp) return;
    if (state.mode === 'boat' && boatControl) {
      boatControl.boarded = false;
      boatControl.speed = 0;
      boatControl.steer = 0;
      state.mode = 'walk';
      if (viewpointId === 'pier' && resetBoatToPier) resetBoatToPier();
    }
    state.autoTour = false;
    state.pos.set(vp.pos[0], vp.pos[1], vp.pos[2]);
    if (state.mode === 'walk') {
      const deckY = getWalkableDeckHeight(vp.pos[0], vp.pos[2]);
      const groundY = deckY !== null ? deckY : Math.max(WORLD.WATER_LEVEL - 0.65, getHeight(vp.pos[0], vp.pos[2]));
      state.pos.y = groundY + 1.68;
    }
    state.yaw = vp.yaw;
    state.pitch = vp.pitch;
    state.velY = 0;
  }

  function setMode(nextMode) {
    if (nextMode === 'boat') {
      boardBoat();
      return;
    }
    if (state.mode === 'boat' && boatControl) {
      boatControl.boarded = false;
      boatControl.speed = 0;
      boatControl.steer = 0;
    }
    state.mode = nextMode === 'fly' ? 'fly' : 'walk';
    if (state.mode === 'fly') {
      state.pos.y = Math.max(state.pos.y + 4.0, getHeight(state.pos.x, state.pos.z) + 5.5);
    } else {
      const deckY = getWalkableDeckHeight(state.pos.x, state.pos.z);
      const gy = deckY !== null ? deckY : Math.max(WORLD.WATER_LEVEL - 0.65, getHeight(state.pos.x, state.pos.z));
      state.pos.y = gy + 1.68;
      state.velY = 0;
    }
  }

  function setAutoTour(val) {
    state.autoTour = !!val;
    if (state.autoTour) {
      if (state.mode === 'boat' && boatControl) {
        boatControl.boarded = false;
        boatControl.speed = 0;
        boatControl.steer = 0;
      }
      state.mode = 'walk';
    }
  }

  function setPhotoMode(val) {
    state.photoMode = !!val;
  }

  // Pointer drag look + click lake for ripples
  domElement.addEventListener('pointerdown', (e) => {
    if (state.introPhase !== 'active') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (activePointerId !== null) return;
    audio.unlock();
    activePointerId = e.pointerId;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    dragDistance = 0;
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    dragDistance += Math.abs(dx) + Math.abs(dy);
    const sens = state.photoMode ? 0.0024 : (e.pointerType === 'touch' ? 0.0046 : 0.0032);
    state.yaw -= dx * sens;
    state.pitch = THREE.MathUtils.clamp(state.pitch - dy * sens, -1.35, 1.35);
  });

  const endLookPointer = (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;
    if (dragDistance < 6 && water && water.waterMesh) {
      const rect = domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(water.waterMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        water.addRipple(pt.x, pt.z, 0.92);
      }
    }
  };
  window.addEventListener('pointerup', endLookPointer);
  window.addEventListener('pointercancel', endLookPointer);

  // Mouse wheel: zoom FOV in photo mode, or adjust altitude smoothly in fly mode
  domElement.addEventListener(
    'wheel',
    (e) => {
      if (state.introPhase !== 'active') return;
      if (state.photoMode) {
        camera.fov = THREE.MathUtils.clamp(camera.fov + e.deltaY * 0.025, 22, 85);
        camera.updateProjectionMatrix();
        return;
      }
      if (state.mode === 'fly') {
        camera.getWorldDirection(forward);
        state.pos.addScaledVector(forward, -e.deltaY * 0.018);
      }
    },
    { passive: true }
  );

  window.addEventListener('keydown', (e) => {
    if (state.introPhase !== 'active') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
    audio.unlock();
    const code = e.code;
    if (code === 'Space') e.preventDefault();
    keys.add(code);
    if (
      state.autoTour &&
      (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' || code.startsWith('Arrow'))
    ) {
      state.autoTour = false;
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  function update(dt, elapsed, timeOfDay, weatherState, onLandmarkChange, onIntroComplete) {
    if (state.introPhase === 'cover') {
      const calm = reducedMotionQuery && reducedMotionQuery.matches;
      const swayX = calm ? 0 : Math.sin(elapsed * 0.28) * 0.22;
      const swayY = calm ? 0 : Math.sin(elapsed * 0.41 + 0.8) * 0.045;
      const swayZ = calm ? 0 : Math.cos(elapsed * 0.23) * 0.16;
      coverLivePos.set(
        COVER_SHOT.pos[0] + swayX,
        COVER_SHOT.pos[1] + swayY,
        COVER_SHOT.pos[2] + swayZ
      );
      coverLiveYaw = COVER_SHOT.yaw + (calm ? 0 : Math.sin(elapsed * 0.22) * 0.014);
      coverLivePitch = COVER_SHOT.pitch + (calm ? 0 : Math.cos(elapsed * 0.31) * 0.006);

      camera.position.copy(coverLivePos);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = coverLiveYaw;
      camera.rotation.x = coverLivePitch;
      camera.rotation.z = 0;
      state.promptText = '';
      return;
    }

    if (state.introPhase === 'entering') {
      const dur = Math.max(0.15, COVER_SHOT.transitionSec);
      state.introProgress = Math.min(1.0, state.introProgress + dt / dur);
      const t = state.introProgress;
      // Double smoothstep quintic-feel cinematic S-curve (zero jerk at start and landing)
      const s1 = t * t * (3.0 - 2.0 * t);
      const ease = s1 * s1 * (3.0 - 2.0 * s1);

      camera.position.x = THREE.MathUtils.lerp(introFromPos.x, state.pos.x, ease);
      camera.position.y = THREE.MathUtils.lerp(introFromPos.y, state.pos.y, ease);
      camera.position.z = THREE.MathUtils.lerp(introFromPos.z, state.pos.z, ease);

      let dYaw = state.yaw - introFromYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;

      camera.rotation.order = 'YXZ';
      camera.rotation.y = introFromYaw + dYaw * ease;
      camera.rotation.x = THREE.MathUtils.lerp(introFromPitch, state.pitch, ease);
      camera.rotation.z = 0;
      state.promptText = '';

      if (state.introProgress >= 1.0) {
        state.introPhase = 'active';
        audio.playFootstep('wood', false, false);
        if (onIntroComplete) onIntroComplete();
      }
      return;
    }

    if (state.photoMode) {
      camera.position.copy(state.pos);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = state.yaw;
      camera.rotation.x = state.pitch;
      camera.rotation.z = 0;
      return;
    }

    const eyeHeight = 1.68;
    const isShift = keys.has('ShiftLeft') || keys.has('ShiftRight');

    if (state.autoTour) {
      // Smooth steady gimbal walk along closed alpine valley loop
      state.tourT = (state.tourT + dt * 0.0068) % 1.0;
      tourCurve.getPointAt(state.tourT, tourPos);
      tourCurve.getPointAt((state.tourT + 0.012) % 1.0, tourAhead);

      const deckY = getWalkableDeckHeight(tourPos.x, tourPos.z);
      const groundY = deckY !== null ? deckY : Math.max(WORLD.WATER_LEVEL - 0.3, getHeight(tourPos.x, tourPos.z));
      const bob = Math.sin(elapsed * 5.2) * 0.032;
      state.pos.x = THREE.MathUtils.lerp(state.pos.x, tourPos.x, Math.min(1, dt * 4.5));
      state.pos.z = THREE.MathUtils.lerp(state.pos.z, tourPos.z, Math.min(1, dt * 4.5));
      state.pos.y = THREE.MathUtils.lerp(state.pos.y, groundY + eyeHeight + bob, Math.min(1, dt * 5.0));

      if (!dragging) {
        const targetYaw = Math.atan2(-(tourAhead.x - tourPos.x), -(tourAhead.z - tourPos.z));
        let diff = targetYaw - state.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        state.yaw += diff * Math.min(1, dt * 1.4);
        state.pitch = THREE.MathUtils.lerp(state.pitch, -0.02, Math.min(1, dt * 1.6));
      }

      // Trigger subtle automatic footsteps during tour
      const prevPhase = state.stepPhase;
      state.stepPhase += dt * 1.75;
      if (Math.floor(state.stepPhase) > Math.floor(prevPhase)) {
        const surf = classifySurface(state.pos.x, state.pos.z, getHeight(state.pos.x, state.pos.z), deckY, (weatherState.totalSnowLineDrop !== undefined ? weatherState.totalSnowLineDrop : weatherState.snowLineDrop));
        audio.playFootstep(surf, false, false);
      }
    } else if (state.mode === 'boat' && boatControl) {
      // First-person wooden alpine rowboat physics & rowing strokes
      const kbThrust =
        (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const kbSteer =
        (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) -
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
      const thrustInput = THREE.MathUtils.clamp(kbThrust + virtualMoveZ, -1, 1);
      const steerInput = THREE.MathUtils.clamp(kbSteer - virtualMoveX, -1, 1);

      const maxSpeed = isShift ? 6.4 : 4.1;
      const accel = isShift ? 6.8 : 4.6;
      if (thrustInput !== 0) {
        boatControl.speed += thrustInput * accel * dt;
      } else {
        // Gentle water hydrodynamic drag
        boatControl.speed *= Math.exp(-1.55 * dt);
      }
      boatControl.speed = THREE.MathUtils.clamp(boatControl.speed, -maxSpeed * 0.52, maxSpeed);
      if (Math.abs(boatControl.speed) < 0.015 && thrustInput === 0) boatControl.speed = 0;

      // Smooth rudder / differential oar turning
      const targetSteer = steerInput;
      boatControl.steer += (targetSteer - boatControl.steer) * Math.min(1, dt * 6.5);
      const turnRate = (0.72 + Math.min(0.45, Math.abs(boatControl.speed) * 0.10)) * boatControl.steer;
      const dYaw = turnRate * dt;
      const nextYaw = boatControl.yaw + dYaw;

      // Forward direction in local boat space is -Z -> world (-sin(yaw), -cos(yaw))
      const nx = boatControl.x - Math.sin(nextYaw) * boatControl.speed * dt;
      const nz = boatControl.z - Math.cos(nextYaw) * boatControl.speed * dt;

      if (isBoatHullClear(nx, nz, nextYaw)) {
        boatControl.x = nx;
        boatControl.z = nz;
        boatControl.yaw = nextYaw;
        if (!dragging) state.yaw += dYaw;
      } else if (isBoatHullClear(boatControl.x, boatControl.z, nextYaw)) {
        // Allow pivoting away from shallow shoreline / pier without getting stuck
        boatControl.yaw = nextYaw;
        boatControl.speed *= -0.18;
        if (!dragging) state.yaw += dYaw;
      } else {
        boatControl.speed *= -0.2;
      }

      // Advance rhythmic rowing stroke phase & fire synchronized oar splash audio + left/right blade ripples
      const rowActive = Math.abs(thrustInput) > 0 || Math.abs(steerInput) > 0;
      if (rowActive) {
        const strokeFreq = isShift ? 3.9 : 2.85;
        boatControl.strokePhase += dt * strokeFreq;
        const curStroke = Math.floor((boatControl.strokePhase + 0.5) / (Math.PI * 2));
        if (curStroke > state.lastStrokeCount) {
          state.lastStrokeCount = curStroke;
          audio.playOarStroke(isShift ? 1.0 : 0.72);
          if (water) {
            const cosY = Math.cos(boatControl.yaw);
            const sinY = Math.sin(boatControl.yaw);
            // Left & right oar blade tips (~1.75m abeam of hull)
            water.addRipple(boatControl.x - cosY * 1.72, boatControl.z + sinY * 1.72, 0.62, elapsed);
            water.addRipple(boatControl.x + cosY * 1.72, boatControl.z - sinY * 1.72, 0.62, elapsed);
          }
        }
      }

      // Continuous bow & stern wake ripples while gliding across the lake
      if (Math.abs(boatControl.speed) > 0.65 && water) {
        state.wakeRippleTimer -= dt;
        if (state.wakeRippleTimer <= 0) {
          state.wakeRippleTimer = Math.max(0.18, 0.44 - Math.abs(boatControl.speed) * 0.045);
          const sinY = Math.sin(boatControl.yaw);
          const cosY = Math.cos(boatControl.yaw);
          // Stern trail ripple (+Z local = +sinY, +cosY)
          water.addRipple(boatControl.x + sinY * 1.65, boatControl.z + cosY * 1.65, 0.48, elapsed);
        }
      }

      // Occasional soft wooden hull creak while drifting on waves
      state.boatCreakTimer -= dt;
      if (state.boatCreakTimer <= 0) {
        state.boatCreakTimer = 9.0 + Math.random() * 11.0;
        if (Math.abs(boatControl.steer) > 0.25 || weatherState.effectiveWind > 0.45) {
          audio.playBoatCreak();
        }
      }

      // Position seated first-person camera on mid-aft thwart looking over the bow & oars
      const seatSin = Math.sin(boatControl.yaw);
      const seatCos = Math.cos(boatControl.yaw);
      const seatLocalZ = 0.52;
      state.pos.set(
        boatControl.x + seatSin * seatLocalZ,
        WORLD.WATER_LEVEL + 1.24 + boatControl.heave,
        boatControl.z + seatCos * seatLocalZ
      );
    } else if (state.mode === 'fly') {
      // Free-fly camera (allows soaring over snow peaks OR diving under glacier water!)
      const speed = isShift ? 34.0 : 14.5;
      forward.set(-Math.sin(state.yaw) * Math.cos(state.pitch), Math.sin(state.pitch), -Math.cos(state.yaw) * Math.cos(state.pitch)).normalize();
      right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
      moveVec.set(0, 0, 0);
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveVec.add(forward);
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveVec.sub(forward);
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveVec.add(right);
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveVec.sub(right);
      if (Math.abs(virtualMoveZ) > 0.04) moveVec.addScaledVector(forward, virtualMoveZ);
      if (Math.abs(virtualMoveX) > 0.04) moveVec.addScaledVector(right, virtualMoveX);
      if (keys.has('KeyE') || keys.has('Space') || virtualJumpQueued) moveVec.y += 1;
      if (keys.has('KeyQ') || keys.has('ControlLeft')) moveVec.y -= 1;
      virtualJumpQueued = false;

      if (moveVec.lengthSq() > 0) {
        moveVec.normalize().multiplyScalar(speed * dt);
        state.pos.add(moveVec);
      }

      // Clamp to world bounds & keep above solid terrain (allows diving below water surface!)
      const lim = WORLD.HALF_SIZE - 14;
      state.pos.x = THREE.MathUtils.clamp(state.pos.x, -lim, lim);
      state.pos.z = THREE.MathUtils.clamp(state.pos.z, -lim, lim);
      const minFlyY = getHeight(state.pos.x, state.pos.z) + 0.65;
      state.pos.y = THREE.MathUtils.clamp(state.pos.y, minFlyY, 145);
    } else {
      // First-person realistic alpine hiking mode
      forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
      right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
      moveVec.set(0, 0, 0);
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveVec.add(forward);
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveVec.sub(forward);
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveVec.add(right);
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveVec.sub(right);
      if (Math.abs(virtualMoveZ) > 0.04) moveVec.addScaledVector(forward, virtualMoveZ);
      if (Math.abs(virtualMoveX) > 0.04) moveVec.addScaledVector(right, virtualMoveX);

      const curTerrainH = getHeight(state.pos.x, state.pos.z);
      const curDeckY = getWalkableDeckHeight(state.pos.x, state.pos.z);
      const wading = curDeckY === null && curTerrainH < WORLD.WATER_LEVEL - 0.04;
      const baseSpeed = isShift ? 8.8 : 4.6;
      const speed = wading ? baseSpeed * 0.58 : baseSpeed;

      let movedDist = 0;
      if (moveVec.lengthSq() > 0) {
        moveVec.normalize().multiplyScalar(speed * dt);
        const nx = THREE.MathUtils.clamp(state.pos.x + moveVec.x, -(WORLD.HALF_SIZE - 16), WORLD.HALF_SIZE - 16);
        const nz = THREE.MathUtils.clamp(state.pos.z + moveVec.z, -(WORLD.HALF_SIZE - 16), WORLD.HALF_SIZE - 16);
        const nextDeck = getWalkableDeckHeight(nx, nz);
        const nextH = getHeight(nx, nz);
        const nextSlope = getSlope(nx, nz);

        // Steep cliff resistance & deep-water wading limit (unless walking on wooden pier!)
        const tooSteep = nextDeck === null && nextSlope > 0.92 && nextH > curTerrainH;
        const tooDeep = nextDeck === null && nextH < WORLD.WATER_LEVEL - 1.15;
        const insideCabin = Math.hypot(nx - CABIN.x, nz - CABIN.z) < 3.55;
        if (!tooSteep && !tooDeep && !insideCabin) {
          movedDist = Math.hypot(nx - state.pos.x, nz - state.pos.z);
          state.pos.x = nx;
          state.pos.z = nz;
        }
      }

      const finalDeck = getWalkableDeckHeight(state.pos.x, state.pos.z);
      const finalTerrainH = getHeight(state.pos.x, state.pos.z);
      const floorY = finalDeck !== null ? finalDeck : finalTerrainH;
      state.onPier = finalDeck !== null;

      // Jump & gravity
      if ((keys.has('Space') || virtualJumpQueued) && state.onGround) {
        state.velY = 5.4;
        state.onGround = false;
      }
      virtualJumpQueued = false;
      state.velY -= 15.2 * dt;
      state.pos.y += state.velY * dt;

      const targetEyeY = floorY + eyeHeight;
      if (state.pos.y <= targetEyeY) {
        if (!state.onGround && state.velY < -3.2) {
          const surf = classifySurface(state.pos.x, state.pos.z, finalTerrainH, finalDeck, (weatherState.totalSnowLineDrop !== undefined ? weatherState.totalSnowLineDrop : weatherState.snowLineDrop));
          audio.playFootstep(surf, isShift, true);
        }
        state.pos.y = targetEyeY;
        state.velY = 0;
        state.onGround = true;
      }

      // Subtle hiking head bob + surface-aware footsteps + wading ripples
      if (movedDist > 0.002 && state.onGround) {
        const freq = isShift ? 2.65 : 1.75;
        const prev = state.stepPhase;
        state.stepPhase += dt * freq;
        if (Math.floor(state.stepPhase) > Math.floor(prev)) {
          const surf = classifySurface(state.pos.x, state.pos.z, finalTerrainH, finalDeck, (weatherState.totalSnowLineDrop !== undefined ? weatherState.totalSnowLineDrop : weatherState.snowLineDrop));
          audio.playFootstep(surf, isShift, false);
        }
        if (wading) {
          state.wadeRippleTimer -= dt;
          if (state.wadeRippleTimer <= 0) {
            state.wadeRippleTimer = 0.28;
            water.addRipple(state.pos.x, state.pos.z, 0.72, elapsed);
          }
        }
      }
    }

    // Apply camera transform with delicate walking sway
    const walkBob =
      !state.autoTour && state.mode === 'walk' && state.onGround
        ? Math.sin(state.stepPhase * Math.PI * 2) * (keys.size > 0 ? 0.038 : 0.006)
        : 0;
    camera.position.set(state.pos.x, state.pos.y + walkBob, state.pos.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = state.yaw;
    camera.rotation.x = state.pitch;
    camera.rotation.z = state.mode === 'boat' && boatControl ? boatControl.roll * 0.28 : 0;

    // Context-sensitive boarding / disembarking HUD prompt
    if (boatControl && !state.autoTour && !state.photoMode) {
      if (state.mode === 'boat') {
        const distPier = Math.hypot(boatControl.x - PIER.x, boatControl.z - 38.4);
        if (distPier < 11.5) {
          state.promptText = '按 F 系泊登岸';
        } else if (findNearbyDryShore(boatControl.x, boatControl.z)) {
          state.promptText = '按 F 靠岸下船';
        } else {
          state.promptText = '';
        }
      } else if (state.mode === 'walk') {
        const distBoat = Math.hypot(state.pos.x - boatControl.x, state.pos.z - boatControl.z);
        state.promptText = distBoat < 8.5 ? '按 F 登舟泛湖' : '';
      } else {
        state.promptText = '';
      }
    } else {
      state.promptText = '';
    }

    // Documentary Landmark trigger check
    if (onLandmarkChange) {
      let found = null;
      for (const lm of LANDMARKS) {
        const d = Math.hypot(state.pos.x - lm.pos[0], state.pos.z - lm.pos[1]);
        if (d < lm.radius) {
          found = lm;
          break;
        }
      }
      if (found && found.id !== state.activeLandmark) {
        state.activeLandmark = found.id;
        state.landmarkTimer = 7.5;
        const period =
          timeOfDay < 8.5 && timeOfDay >= 4.5
            ? 'dawn'
            : timeOfDay >= 8.5 && timeOfDay < 16.5
              ? 'day'
              : timeOfDay >= 16.5 && timeOfDay < 20.5
                ? 'dusk'
                : 'night';
        onLandmarkChange({ title: found.name, text: found.captions[period] });
      } else if (!found && state.landmarkTimer > 0) {
        state.landmarkTimer -= dt;
        if (state.landmarkTimer <= 0) {
          state.activeLandmark = null;
          onLandmarkChange(null);
        }
      }
    }
  }

  return {
    state,
    teleportTo,
    setMode,
    setAutoTour,
    setPhotoMode,
    toggleBoat,
    boardBoat,
    disembarkBoat,
    enterValley,
    skipCover,
    setVirtualMove,
    triggerJump,
    applyCameraPose,
    update,
  };
}
