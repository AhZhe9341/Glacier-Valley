import * as THREE from 'three';

export function createPostProcess(renderer) {
  const rtParams = {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  };

  let width = 1;
  let height = 1;
  const renderTarget = new THREE.WebGLRenderTarget(1, 1, rtParams);
  renderTarget.depthTexture = new THREE.DepthTexture(1, 1);
  renderTarget.depthTexture.type = THREE.UnsignedIntType;

  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    tColor: { value: renderTarget.texture },
    tDepth: { value: renderTarget.depthTexture },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
    uSunVisible: { value: 0.0 },
    uSunColor: { value: new THREE.Color(1.0, 0.85, 0.65) },
    uGodRayStrength: { value: 0.32 },
    uGodRaySteps: { value: 14 },
    uExposure: { value: 1.0 },
    uTime: { value: 0.0 },
    uUnderwater: { value: 0.0 },
    uUnderwaterDepth: { value: 0.0 },
    uLightningFlash: { value: 0.0 },
    uDofStrength: { value: 0.0 },
    uFocusDist: { value: 24.0 },
    uCameraNear: { value: 0.15 },
    uCameraFar: { value: 760.0 },
    uBloomEnabled: { value: 1.0 },
    uLetterbox: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tColor;
      uniform sampler2D tDepth;
      uniform vec2 uResolution;
      uniform vec2 uSunScreen;
      uniform float uSunVisible;
      uniform vec3 uSunColor;
      uniform float uGodRayStrength;
      uniform int uGodRaySteps;
      uniform float uExposure;
      uniform float uTime;
      uniform float uUnderwater;
      uniform float uUnderwaterDepth;
      uniform float uLightningFlash;
      uniform float uDofStrength;
      uniform float uFocusDist;
      uniform float uCameraNear;
      uniform float uCameraFar;
      uniform float uBloomEnabled;
      uniform float uLetterbox;

      varying vec2 vUv;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec3 acesFilm(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      float causticPattern(vec2 p, float t) {
        vec2 i = p;
        float c = 0.0;
        for (int n = 0; n < 3; n++) {
          float tn = t * (0.45 + float(n) * 0.18);
          i = p + vec2(cos(tn - i.x) + sin(tn + i.y), sin(tn - i.y) + cos(tn + i.x));
          c += 1.0 / max(0.08, length(vec2(p.x / (sin(i.x + tn) * 0.5 + 0.6), p.y / (cos(i.y + tn) * 0.5 + 0.6))));
        }
        return clamp((c / 3.0 - 0.8) * 0.45, 0.0, 1.0);
      }

      void main() {
        vec2 uv = vUv;

        // Subtle underwater refraction wave when camera is submerged
        if (uUnderwater > 0.001) {
          vec2 wave = vec2(
            sin(uv.y * 22.0 + uTime * 2.4) * 0.0028,
            cos(uv.x * 18.0 + uTime * 2.0) * 0.0022
          );
          uv = clamp(uv + wave * uUnderwater, 0.001, 0.999);
        }

        vec3 col = texture2D(tColor, uv).rgb;
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));

        // Single-pass lightweight Photo Mode Depth-of-Field (uses existing depth buffer, zero extra targets)
        if (uDofStrength > 0.005) {
          float rawD = texture2D(tDepth, uv).r;
          // Linearize depth using live camera near/far planes
          float zNdc = rawD * 2.0 - 1.0;
          float linD = (2.0 * uCameraNear * uCameraFar) / max(0.001, uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear));
          float coc = clamp(abs(linD - uFocusDist) / max(4.0, uFocusDist * 1.15), 0.0, 1.0) * uDofStrength;
          if (coc > 0.015) {
            float rad = coc * 4.5;
            vec3 dofAccum = col;
            dofAccum += texture2D(tColor, clamp(uv + vec2( rad,  0.0) * texel, 0.001, 0.999)).rgb;
            dofAccum += texture2D(tColor, clamp(uv + vec2(-rad,  0.0) * texel, 0.001, 0.999)).rgb;
            dofAccum += texture2D(tColor, clamp(uv + vec2( 0.0,  rad) * texel, 0.001, 0.999)).rgb;
            dofAccum += texture2D(tColor, clamp(uv + vec2( 0.0, -rad) * texel, 0.001, 0.999)).rgb;
            dofAccum += texture2D(tColor, clamp(uv + vec2( rad * 0.7,  rad * 0.7) * texel, 0.001, 0.999)).rgb;
            dofAccum += texture2D(tColor, clamp(uv + vec2(-rad * 0.7,  rad * 0.7) * texel, 0.001, 0.999)).rgb;
            dofAccum += texture2D(tColor, clamp(uv + vec2( rad * 0.7, -rad * 0.7) * texel, 0.001, 0.999)).rgb;
            dofAccum += texture2D(tColor, clamp(uv + vec2(-rad * 0.7, -rad * 0.7) * texel, 0.001, 0.999)).rgb;
            col = mix(col, dofAccum / 9.0, clamp(coc * 1.25, 0.0, 1.0));
          }
        }

        // 9-tap subtle photographic bloom (skipped on Low quality tier to save iGPU bandwidth)
        if (uBloomEnabled > 0.5) {
          vec3 bloom = vec3(0.0);
          float weights[9];
          weights[0] = 0.075; weights[1] = 0.124; weights[2] = 0.075;
          weights[3] = 0.124; weights[4] = 0.204; weights[5] = 0.124;
          weights[6] = 0.075; weights[7] = 0.124; weights[8] = 0.075;
          int idx = 0;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec3 s = texture2D(tColor, uv + vec2(float(x), float(y)) * texel * 2.6).rgb;
              float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
              bloom += max(vec3(0.0), s - vec3(1.08)) * smoothstep(1.0, 1.8, luma) * weights[idx++];
            }
          }
          col += bloom * 0.28;
        }

        // 18-step depth-occluded screen-space God Rays
        if (uSunVisible > 0.001 && uGodRayStrength > 0.001 && uUnderwater < 0.5) {
          float fSteps = max(1.0, float(uGodRaySteps));
          vec2 delta = (uSunScreen - uv) / fSteps;
          vec2 sampleUv = uv + delta * hash12(uv * uResolution + uTime);
          float decay = 1.0;
          float rayAccum = 0.0;
          for (int i = 0; i < 18; i++) {
            if (i >= uGodRaySteps) break;
            sampleUv += delta;
            if (sampleUv.x >= 0.0 && sampleUv.x <= 1.0 && sampleUv.y >= 0.0 && sampleUv.y <= 1.0) {
              float d = texture2D(tDepth, sampleUv).r;
              float skyMask = step(0.9992, d);
              rayAccum += skyMask * decay;
            }
            decay *= 0.915;
          }
          float sunDist = length((uv - uSunScreen) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0));
          float radial = exp(-sunDist * 1.45);
          col += uSunColor * (rayAccum / fSteps) * radial * uGodRayStrength * uSunVisible * (1.0 - uUnderwater);
        }

        // Underwater blue-green glacial tint & subtle dancing caustics
        if (uUnderwater > 0.001) {
          float depthAtten = clamp(uUnderwaterDepth * 0.18, 0.0, 0.75);
          vec3 waterTint = mix(vec3(0.10, 0.34, 0.40), vec3(0.03, 0.13, 0.19), depthAtten);
          col = mix(col, col * vec3(0.45, 0.82, 0.88) + waterTint * 0.22, uUnderwater * (0.62 + depthAtten * 0.28));
          float c = causticPattern(uv * 5.2, uTime);
          col += vec3(0.18, 0.42, 0.46) * c * uUnderwater * (1.0 - depthAtten) * 0.35 * max(0.2, uSunVisible + 0.4);
        }

        // Lightning momentary atmospheric over-exposure pulse
        col *= (1.0 + uLightningFlash * 0.55);

        // Single-pass ACES Filmic tone mapping + sRGB gamma
        col *= uExposure;
        col = acesFilm(col);
        col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

        // Subtle photographic vignette + delicate film grain
        vec2 centered = vUv - 0.5;
        float vig = 1.0 - dot(centered, centered) * (0.38 + uUnderwater * 0.45);
        col *= clamp(vig, 0.65, 1.0);

        float grain = (hash12(vUv * uResolution + fract(uTime * 17.3)) - 0.5) * 0.018;
        col = clamp(col + grain, 0.0, 1.0);

        // Optional 2.39:1 Anamorphic Cinema Letterbox in Photo Mode (baked directly into PNG export!)
        if (uLetterbox > 0.01) {
          float curAspect = uResolution.x / max(1.0, uResolution.y);
          float targetH = min(1.0, curAspect / 2.39);
          float bar = max(0.06, (1.0 - targetH) * 0.5);
          float inFrame = step(bar, vUv.y) * step(vUv.y, 1.0 - bar);
          col *= mix(1.0, inFrame, uLetterbox);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  postScene.add(quad);

  function setSize(w, h) {
    width = Math.max(1, Math.floor(w));
    height = Math.max(1, Math.floor(h));
    renderTarget.setSize(width, height);
    uniforms.uResolution.value.set(width, height);
  }

  return {
    renderTarget,
    uniforms,
    setSize,
    render() {
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    },
    dispose() {
      renderTarget.dispose();
      renderTarget.depthTexture.dispose();
      mat.dispose();
      quad.geometry.dispose();
    },
  };
}
