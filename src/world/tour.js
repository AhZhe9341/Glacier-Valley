import * as THREE from 'three';
import { WORLD, LANDMARKS, TOUR_CONTROL_POINTS, VIEWPOINTS } from '../config.js';

export function createTourController(camera, domElement, { getHeight, getSlope, getWalkableDeckHeight, audio, water }) {
  const state = {
    mode: 'walk', // 'walk' | 'fly'
    autoTour: false,
    photoMode: false,
    yaw: VIEWPOINTS[0].yaw,
    pitch: VIEWPOINTS[0].pitch,
    pos: new THREE.Vector3(...VIEWPOINTS[0].pos),
    velY: 0,
    onGround: true,
    onPier: true,
    stepPhase: 0,
    wadeRippleTimer: 0,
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
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let dragDistance = 0;

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveVec = new THREE.Vector3();
  const tourPos = new THREE.Vector3();
  const tourAhead = new THREE.Vector3();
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

  function teleportTo(viewpointId) {
    const vp = VIEWPOINTS.find((v) => v.id === viewpointId);
    if (!vp) return;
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
      state.mode = 'walk';
    }
  }

  function setPhotoMode(val) {
    state.photoMode = !!val;
  }

  // Pointer drag look + click lake for ripples
  domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    audio.unlock();
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    dragDistance = 0;
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    dragDistance += Math.abs(dx) + Math.abs(dy);
    const sens = state.photoMode ? 0.0024 : 0.0032;
    state.yaw -= dx * sens;
    state.pitch = THREE.MathUtils.clamp(state.pitch - dy * sens, -1.35, 1.35);
  });

  window.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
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
  });

  // Mouse wheel: zoom FOV in photo mode, or adjust altitude smoothly in fly mode
  domElement.addEventListener(
    'wheel',
    (e) => {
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
    audio.unlock();
    const code = e.code;
    keys.add(code);
    if (
      state.autoTour &&
      (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' || code.startsWith('Arrow'))
    ) {
      state.autoTour = false;
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  function update(dt, elapsed, timeOfDay, weatherState, onLandmarkChange) {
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
      if (keys.has('KeyE') || keys.has('Space')) moveVec.y += 1;
      if (keys.has('KeyQ') || keys.has('ControlLeft')) moveVec.y -= 1;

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
        if (!tooSteep && !tooDeep) {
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
      if (keys.has('Space') && state.onGround) {
        state.velY = 5.4;
        state.onGround = false;
      }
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
    camera.rotation.z = 0;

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
    update,
  };
}
