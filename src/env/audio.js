export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let underwaterFilter = null;
  let windGain = null;
  let windFilter = null;
  let waveGain = null;
  let waveFilter = null;
  let wavePanner = null;
  let streamGain = null;
  let streamFilter = null;
  let streamPanner = null;
  let rainGain = null;
  let rainFilter = null;
  let fireGain = null;
  let fireFilter = null;
  let firePanner = null;
  let crackleTimer = 0.2;
  let noiseBuf = null;
  let pinkBuf = null;

  let enabled = true;
  let volume = 0.65;
  let initialized = false;

  function makeBuffers(audioCtx) {
    const len = audioCtx.sampleRate * 3;
    const white = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const pink = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const wd = white.getChannelData(0);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      wd[i] = w;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    return { white, pink };
  }

  function createHrtfPanner({ refDistance = 8, maxDistance = 120, rolloffFactor = 1.25 } = {}) {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloffFactor;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    panner.coneOuterGain = 1;
    return panner;
  }

  function setPannerPos(panner, x, y, z, now, smooth = true) {
    if (!panner) return;
    if (panner.positionX) {
      if (smooth) {
        panner.positionX.setTargetAtTime(x, now, 0.04);
        panner.positionY.setTargetAtTime(y, now, 0.04);
        panner.positionZ.setTargetAtTime(z, now, 0.04);
      } else {
        panner.positionX.setValueAtTime(x, now);
        panner.positionY.setValueAtTime(y, now);
        panner.positionZ.setValueAtTime(z, now);
      }
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(x, y, z);
    }
  }

  function syncListener(pos, fwd, up, now) {
    if (!ctx || !ctx.listener || !pos || !fwd || !up) return;
    const listener = ctx.listener;
    if (listener.positionX && listener.forwardX && listener.upX) {
      listener.positionX.setTargetAtTime(pos.x, now, 0.03);
      listener.positionY.setTargetAtTime(pos.y, now, 0.03);
      listener.positionZ.setTargetAtTime(pos.z, now, 0.03);
      listener.forwardX.setTargetAtTime(fwd.x, now, 0.03);
      listener.forwardY.setTargetAtTime(fwd.y, now, 0.03);
      listener.forwardZ.setTargetAtTime(fwd.z, now, 0.03);
      listener.upX.setTargetAtTime(up.x, now, 0.03);
      listener.upY.setTargetAtTime(up.y, now, 0.03);
      listener.upZ.setTargetAtTime(up.z, now, 0.03);
    } else {
      if (typeof listener.setPosition === 'function') {
        listener.setPosition(pos.x, pos.y, pos.z);
      }
      if (typeof listener.setOrientation === 'function') {
        listener.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
      }
    }
  }

  function createLoop(buffer, filterType, freq, q, destination) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    src.start();
    return { src, filter, gain };
  }

  function unlock() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    const bufs = makeBuffers(ctx);
    noiseBuf = bufs.white;
    pinkBuf = bufs.pink;

    masterGain = ctx.createGain();
    masterGain.gain.value = enabled ? volume : 0.0;
    masterGain.connect(ctx.destination);

    // Master underwater lowpass filter (20kHz on air -> 360Hz submerged)
    underwaterFilter = ctx.createBiquadFilter();
    underwaterFilter.type = 'lowpass';
    underwaterFilter.frequency.value = 20000;
    underwaterFilter.Q.value = 0.7;
    underwaterFilter.connect(masterGain);

    // 1. Ambient Alpine Wind bed (enveloping non-directional atmospheric layer)
    const wind = createLoop(pinkBuf, 'bandpass', 240, 0.9, underwaterFilter);
    windFilter = wind.filter;
    windGain = wind.gain;

    // 2. HRTF 3D Spatial Lakeside Lapping Waves
    wavePanner = createHrtfPanner({ refDistance: 7.5, maxDistance: 85, rolloffFactor: 1.35 });
    wavePanner.connect(underwaterFilter);
    const wave = createLoop(pinkBuf, 'lowpass', 420, 0.6, wavePanner);
    waveFilter = wave.filter;
    waveGain = wave.gain;

    // 3. HRTF 3D Spatial Glacial Mountain Stream
    streamPanner = createHrtfPanner({ refDistance: 5.5, maxDistance: 95, rolloffFactor: 1.4 });
    streamPanner.connect(underwaterFilter);
    const stream = createLoop(noiseBuf, 'bandpass', 1150, 0.75, streamPanner);
    streamFilter = stream.filter;
    streamGain = stream.gain;

    // 4. Ambient Rain / Storm hiss
    const rain = createLoop(noiseBuf, 'bandpass', 2400, 0.45, underwaterFilter);
    rainFilter = rain.filter;
    rainGain = rain.gain;

    // 5. HRTF 3D Spatial Nordic Cabin Hearth Fireplace Bed
    firePanner = createHrtfPanner({ refDistance: 5.5, maxDistance: 44, rolloffFactor: 1.55 });
    firePanner.connect(underwaterFilter);
    const fire = createLoop(pinkBuf, 'bandpass', 360, 0.85, firePanner);
    fireFilter = fire.filter;
    fireGain = fire.gain;

    initialized = true;
  }

  function update(elapsed, params) {
    if (!initialized || !ctx) return;
    const {
      windSpeed,
      altitude,
      shoreDist,
      streamDist,
      rainIntensity,
      underwater,
      listenerPos,
      listenerForward,
      listenerUp,
      streamPos,
      lakePos,
      cabinPos,
      inBoat = false,
      boatSpeed = 0,
      dt = 0.016,
    } = params;

    const now = ctx.currentTime;
    syncListener(listenerPos, listenerForward, listenerUp, now);

    const targetMaster = enabled ? volume : 0.0;
    masterGain.gain.setTargetAtTime(targetMaster, now, 0.08);

    // Underwater acoustic muffling across entire 3D soundscape
    const targetCutoff = underwater > 0.05 ? 360 : 20000;
    underwaterFilter.frequency.setTargetAtTime(targetCutoff, now, 0.09);

    // Wind: stronger with wind slider & higher altitude
    const altBoost = Math.max(0, Math.min(1, altitude / 42));
    const gust = 0.78 + 0.22 * Math.sin(elapsed * 0.42) * Math.cos(elapsed * 0.19);
    const wLevel = (0.045 + windSpeed * 0.16 + altBoost * 0.08) * gust;
    windGain.gain.setTargetAtTime(wLevel, now, 0.15);
    windFilter.frequency.setTargetAtTime(180 + windSpeed * 320 + altBoost * 150 + gust * 60, now, 0.2);

    // HRTF Lakeside waves (seamlessly transitions to hull-lapping glide water when rowing in mid-lake!)
    if (lakePos) {
      setPannerPos(wavePanner, lakePos.x, lakePos.y, lakePos.z, now, true);
    }
    const shoreFade = inBoat ? 1.0 : Math.max(0, 1.0 - shoreDist / 48.0);
    const wavePulse = 0.65 + 0.35 * Math.sin(elapsed * 1.15);
    const boatGlide = inBoat ? Math.min(0.16, Math.abs(boatSpeed) * 0.032) : 0.0;
    const waveLevel = shoreFade * (0.09 + windSpeed * 0.14) * wavePulse + boatGlide;
    waveGain.gain.setTargetAtTime(waveLevel, now, 0.15);
    waveFilter.frequency.setTargetAtTime(340 + windSpeed * 260 + wavePulse * 140 + boatGlide * 1800, now, 0.15);

    // HRTF Mountain stream positioned dynamically at closest spline point
    if (streamPos) {
      setPannerPos(streamPanner, streamPos.x, streamPos.y, streamPos.z, now, true);
    }
    const streamFade = Math.max(0, 1.0 - streamDist / 68.0);
    const streamBabble = 0.88 + 0.12 * Math.sin(elapsed * 3.7);
    streamGain.gain.setTargetAtTime(streamFade * 0.34 * streamBabble, now, 0.12);
    streamFilter.frequency.setTargetAtTime(980 + streamFade * 680 + Math.sin(elapsed * 2.1) * 140, now, 0.12);

    // Rain ambience
    rainGain.gain.setTargetAtTime(rainIntensity * 0.16, now, 0.25);
    rainFilter.frequency.setTargetAtTime(1800 + rainIntensity * 1200, now, 0.25);

    // HRTF 3D Nordic Cabin Hearth Fireplace rumble + stochastic pinewood crackles when nearby
    if (cabinPos && listenerPos && firePanner) {
      setPannerPos(firePanner, cabinPos.x, cabinPos.y, cabinPos.z, now, true);
      const cabDist = Math.hypot(listenerPos.x - cabinPos.x, listenerPos.z - cabinPos.z);
      const cabFade = Math.max(0, 1.0 - cabDist / 38.0);
      const fireBreath = 0.82 + 0.18 * Math.sin(elapsed * 4.3);
      fireGain.gain.setTargetAtTime(cabFade * cabFade * 0.15 * fireBreath, now, 0.15);
      fireFilter.frequency.setTargetAtTime(280 + cabFade * 220 + fireBreath * 65, now, 0.15);

      if (cabFade > 0.12 && enabled) {
        crackleTimer -= dt;
        if (crackleTimer <= 0) {
          crackleTimer = 0.18 + Math.random() * 0.55;
          const pop = ctx.createBufferSource();
          pop.buffer = noiseBuf;
          const pf = ctx.createBiquadFilter();
          pf.type = 'bandpass';
          pf.frequency.value = 1900 + Math.random() * 2400;
          pf.Q.value = 3.2;
          const pg = ctx.createGain();
          pg.gain.setValueAtTime(0.0001, now);
          pg.gain.linearRampToValueAtTime(cabFade * cabFade * (0.08 + Math.random() * 0.08), now + 0.006);
          pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
          pop.connect(pf).connect(pg).connect(firePanner);
          pop.onended = () => {
            try { pop.disconnect(); pf.disconnect(); pg.disconnect(); } catch { /* cleaned */ }
          };
          pop.start(now, Math.random() * 2.0, 0.05);
        }
      }
    }
  }

  // Physically delayed HRTF directional thunderclap synthesizer
  function playThunder(distanceMeters, intensity = 0.9, dir = null, listenerPos = null) {
    if (!initialized || !ctx || !enabled) return;
    const now = ctx.currentTime;
    const distNorm = Math.max(0, Math.min(1, (distanceMeters - 700) / 1800));
    const dur = 3.2 + distNorm * 3.0;
    const amp = Math.max(0.18, intensity * (0.90 - distNorm * 0.42));

    // Spatial HRTF panner anchored along the exact lightning azimuth & elevation
    const thunderPanner = createHrtfPanner({ refDistance: 45, maxDistance: 400, rolloffFactor: 0.45 });
    const ox = listenerPos ? listenerPos.x : 0;
    const oy = listenerPos ? listenerPos.y : 2;
    const oz = listenerPos ? listenerPos.z : 0;
    const dx = dir ? dir.x : 0.2;
    const dy = dir ? dir.y : 0.35;
    const dz = dir ? dir.z : -0.9;
    setPannerPos(thunderPanner, ox + dx * 65, oy + dy * 65, oz + dz * 65, now, false);
    thunderPanner.connect(underwaterFilter);

    // Layer 1: Directional initial sky crack
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = noiseBuf;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(640 - distNorm * 340, now);
    crackFilter.Q.value = 0.8;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.0001, now);
    crackGain.gain.exponentialRampToValueAtTime(amp * (0.62 - distNorm * 0.3), now + 0.04);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    crackSrc.connect(crackFilter).connect(crackGain).connect(thunderPanner);
    crackSrc.onended = () => {
      try { crackSrc.disconnect(); crackFilter.disconnect(); crackGain.disconnect(); } catch { /* cleaned */ }
    };
    crackSrc.start(now);
    crackSrc.stop(now + 0.74);

    // Layer 2: Directional rolling alpine echo rumble (75% HRTF directional + 25% valley bass envelop)
    const rumSrc = ctx.createBufferSource();
    rumSrc.buffer = pinkBuf;
    const rumFilter = ctx.createBiquadFilter();
    rumFilter.type = 'lowpass';
    rumFilter.frequency.setValueAtTime(160 - distNorm * 55, now);
    rumFilter.frequency.exponentialRampToValueAtTime(48, now + dur);

    const rumGain = ctx.createGain();
    rumGain.gain.setValueAtTime(0.0001, now);
    rumGain.gain.linearRampToValueAtTime(amp * 0.92, now + 0.18 + distNorm * 0.25);
    rumGain.gain.linearRampToValueAtTime(amp * 0.52, now + dur * 0.45);
    rumGain.gain.linearRampToValueAtTime(amp * 0.66, now + dur * 0.62);
    rumGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.28;

    rumSrc.connect(rumFilter).connect(rumGain);
    rumGain.connect(thunderPanner);
    rumGain.connect(bedGain).connect(underwaterFilter);

    rumSrc.onended = () => {
      try {
        thunderPanner.disconnect();
        bedGain.disconnect();
      } catch {
        // already disconnected
      }
    };
    rumSrc.start(now);
    rumSrc.stop(now + dur + 0.1);
  }

  // HRTF 3D Soaring Alpine Eagle Cry with mountain canyon echo
  function playEagleCry(worldPos) {
    if (!initialized || !ctx || !enabled || !worldPos) return;
    const now = ctx.currentTime;

    const eaglePanner = createHrtfPanner({ refDistance: 26, maxDistance: 280, rolloffFactor: 1.05 });
    setPannerPos(eaglePanner, worldPos.x, worldPos.y, worldPos.z, now, false);
    eaglePanner.connect(underwaterFilter);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const basePitch = 2580 + Math.random() * 340;
    osc.frequency.setValueAtTime(basePitch * 0.88, now);
    osc.frequency.exponentialRampToValueAtTime(basePitch * 1.06, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(basePitch * 0.66, now + 0.82);

    // Organic avian throat vibrato (FM)
    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.value = 32 + Math.random() * 8;
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(42, now);
    vibGain.gain.exponentialRampToValueAtTime(14, now + 0.82);
    vib.connect(vibGain).connect(osc.frequency);

    // Narrow vocal formant bandpass
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(basePitch * 0.92, now);
    formant.frequency.exponentialRampToValueAtTime(basePitch * 0.68, now + 0.82);
    formant.Q.value = 3.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.075, now + 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.86);

    // Single gentle alpine canyon echo tail
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.44;
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 1550;
    const echoGain = ctx.createGain();
    echoGain.gain.value = 0.32;

    osc.connect(formant).connect(env);
    env.connect(eaglePanner);
    env.connect(delay).connect(echoFilter).connect(echoGain).connect(eaglePanner);

    osc.onended = () => {
      try {
        osc.disconnect();
        vib.disconnect();
        vibGain.disconnect();
        formant.disconnect();
        env.disconnect();
      } catch { /* cleaned */ }
      window.setTimeout(() => {
        try {
          delay.disconnect();
          echoFilter.disconnect();
          echoGain.disconnect();
          eaglePanner.disconnect();
        } catch { /* cleaned */ }
      }, 650);
    };
    osc.start(now);
    vib.start(now);
    osc.stop(now + 0.9);
    vib.stop(now + 0.9);
  }


  // Procedural wooden oar water-dip splash + subtle oarlock creak (Slice 5)
  function playOarStroke(intensity = 0.75) {
    if (!initialized || !ctx || !enabled) return;
    const now = ctx.currentTime;
    const amp = Math.max(0.06, Math.min(0.26, 0.14 * intensity));

    // Layer 1: Water blade plunge & pull swoosh (bandpass noise frequency glide)
    const splash = ctx.createBufferSource();
    splash.buffer = noiseBuf;
    const sf = ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(940 + Math.random() * 220, now);
    sf.frequency.exponentialRampToValueAtTime(340, now + 0.36);
    sf.Q.value = 1.05;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(amp, now + 0.045);
    sg.gain.exponentialRampToValueAtTime(amp * 0.42, now + 0.22);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    splash.connect(sf).connect(sg).connect(underwaterFilter);
    splash.onended = () => {
      try { splash.disconnect(); sf.disconnect(); sg.disconnect(); } catch { /* cleaned */ }
    };
    splash.start(now, Math.random() * 1.8, 0.45);

    // Layer 2: Delicate wooden oarlock rub/creak
    const creak = ctx.createOscillator();
    creak.type = 'triangle';
    const f0 = 165 + Math.random() * 45;
    creak.frequency.setValueAtTime(f0, now + 0.02);
    creak.frequency.exponentialRampToValueAtTime(f0 * 0.72, now + 0.17);
    const cf = ctx.createBiquadFilter();
    cf.type = 'bandpass';
    cf.frequency.value = 280;
    cf.Q.value = 2.6;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, now + 0.02);
    cg.gain.linearRampToValueAtTime(amp * 0.28, now + 0.06);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    creak.connect(cf).connect(cg).connect(underwaterFilter);
    creak.onended = () => {
      try { creak.disconnect(); cf.disconnect(); cg.disconnect(); } catch { /* cleaned */ }
    };
    creak.start(now + 0.02);
    creak.stop(now + 0.21);
  }

  // Soft wooden hull settling timber creak when boarding or turning
  function playBoatCreak() {
    if (!initialized || !ctx || !enabled) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const f0 = 108 + Math.random() * 24;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.linearRampToValueAtTime(f0 * 0.84, now + 0.26);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 210;
    flt.Q.value = 4.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(flt).connect(g).connect(underwaterFilter);
    osc.onended = () => {
      try { osc.disconnect(); flt.disconnect(); g.disconnect(); } catch { /* cleaned */ }
    };
    osc.start(now);
    osc.stop(now + 0.30);
  }

  // 6-surface footsteps: wood (pier), water, snow, rock, gravel, grass
  function playFootstep(surface, isRunning = false, isLanding = false) {
    if (!initialized || !ctx || !enabled) return;
    const now = ctx.currentTime;
    const vol = (isLanding ? 0.24 : isRunning ? 0.16 : 0.11) * (0.85 + Math.random() * 0.3);

    if (surface === 'wood') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const baseF = 118 + Math.random() * 28;
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
      const og = ctx.createGain();
      og.gain.setValueAtTime(vol * 1.15, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(og).connect(underwaterFilter);
      osc.onended = () => {
        try { osc.disconnect(); og.disconnect(); } catch { /* cleaned */ }
      };
      osc.start(now);
      osc.stop(now + 0.1);

      const tap = ctx.createBufferSource();
      tap.buffer = noiseBuf;
      const tf = ctx.createBiquadFilter();
      tf.type = 'bandpass';
      tf.frequency.value = 540 + Math.random() * 140;
      tf.Q.value = 1.6;
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(vol * 0.65, now);
      tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      tap.connect(tf).connect(tg).connect(underwaterFilter);
      tap.onended = () => {
        try { tap.disconnect(); tf.disconnect(); tg.disconnect(); } catch { /* cleaned */ }
      };
      tap.start(now, Math.random() * 1.5, 0.07);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = surface === 'water' || surface === 'gravel' ? noiseBuf : pinkBuf;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    let dur = 0.09;
    if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920 + Math.random() * 350, now);
      filter.frequency.exponentialRampToValueAtTime(340, now + 0.22);
      filter.Q.value = 1.1;
      dur = 0.23;
    } else if (surface === 'snow') {
      filter.type = 'bandpass';
      filter.frequency.value = 1850 + Math.random() * 450;
      filter.Q.value = 0.9;
      dur = 0.11;
    } else if (surface === 'rock') {
      filter.type = 'bandpass';
      filter.frequency.value = 1280 + Math.random() * 320;
      filter.Q.value = 2.2;
      dur = 0.065;
    } else if (surface === 'gravel') {
      filter.type = 'bandpass';
      filter.frequency.value = 2200 + Math.random() * 600;
      filter.Q.value = 1.3;
      dur = 0.085;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 680 + Math.random() * 220;
      dur = 0.095;
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter).connect(gain).connect(underwaterFilter);
    src.onended = () => {
      try { src.disconnect(); filter.disconnect(); gain.disconnect(); } catch { /* cleaned */ }
    };
    src.start(now, Math.random() * 2.0, dur + 0.02);
  }

  return {
    unlock,
    update,
    playThunder,
    playEagleCry,
    playOarStroke,
    playBoatCreak,
    playFootstep,
    setEnabled(val) { enabled = !!val; },
    setVolume(val) { volume = Math.max(0, Math.min(1, val)); },
    isEnabled: () => enabled,
  };
}
