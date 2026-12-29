#!/usr/bin/env node
/**
 * Zero-dependency Static Quality Gate for Glacier Valley (Code-First Three.js).
 * Checks:
 *  1. V8 ESM syntax check on all .js / .mjs files
 *  2. Relative ESM import/export & Worker URL resolution
 *  3. GLSL pow(base, exp) NaN safety (prevents negative base NaN on Intel Iris Xe / Metal)
 *  4. Shader uniform declaration <-> JS uniform key alignment
 *  5. DOM getElementById(...) <-> index.html integrity
 *  6. Engineering hard constraints: a11y viewport, zero localStorage, no TDZ self-init, no hot-path allocs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const errors = [];
const warnings = [];

function walkJs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJs(full, out);
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) out.push(full);
  }
  return out;
}

const jsFiles = walkJs(SRC_DIR);
const relPath = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

// 1. V8 Syntax Check
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    errors.push(`[V8 Syntax] ${relPath(file)}: ${err.stderr?.toString().trim() || err.message}`);
  }
}

// Build export table
const exportsMap = new Map();
for (const file of jsFiles) {
  const code = fs.readFileSync(file, 'utf8');
  const syms = new Set();
  for (const m of code.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_]+)/g)) {
    syms.add(m[1]);
  }
  exportsMap.set(path.normalize(file), syms);
}

// 2. ESM Imports/Exports & Worker URL Check
for (const file of jsFiles) {
  const code = fs.readFileSync(file, 'utf8');
  for (const m of code.matchAll(/import\s+\{([^}]+)\}\s+from\s+['"](\.[^'"]+)['"]/g)) {
    const target = path.normalize(path.join(path.dirname(file), m[2]));
    if (!fs.existsSync(target)) {
      errors.push(`[ESM Import] Missing file ${m[2]} imported by ${relPath(file)}`);
      continue;
    }
    const targetExps = exportsMap.get(target) || new Set();
    for (const raw of m[1].split(',')) {
      const sym = raw.trim().split(/\s+as\s+/)[0].trim();
      if (sym && !targetExps.has(sym)) {
        errors.push(`[ESM Export] '${sym}' not exported by ${relPath(target)} (imported in ${relPath(file)})`);
      }
    }
  }
  for (const m of code.matchAll(/new\s+URL\(\s*['"](\.[^'"]+)['"]/g)) {
    const target = path.normalize(path.join(path.dirname(file), m[1]));
    if (!fs.existsSync(target)) {
      errors.push(`[Worker URL] Missing target ${m[1]} in ${relPath(file)}`);
    }
  }
}

// 3. GLSL pow() NaN Safety Check
const SAFE_POW_BASE = /^(?:max\(|clamp\(|abs\(|smoothstep\(|saturate\(|length\(|[0-9.]+$)/;
for (const file of jsFiles) {
  const code = fs.readFileSync(file, 'utf8');
  for (const tpl of code.matchAll(/\/\*\s*glsl\s*\*\/\s*`([\s\S]*?)`|#include\s+<common>[\s\S]*?`/g)) {
    const glsl = tpl[0];
    let idx = 0;
    while ((idx = glsl.indexOf('pow(', idx)) !== -1) {
      let depth = 0;
      let start = idx + 4;
      let end = start;
      for (let i = start; i < glsl.length; i++) {
        const ch = glsl[i];
        if (ch === '(') depth++;
        else if (ch === ')') {
          if (depth === 0) break;
          depth--;
        } else if (ch === ',' && depth === 0) {
          end = i;
          break;
        }
      }
      const baseExpr = glsl.slice(start, end).trim();
      if (baseExpr && !SAFE_POW_BASE.test(baseExpr)) {
        errors.push(`[GLSL pow() NaN] Potentially negative base in ${relPath(file)}: pow(${baseExpr}, ...)`);
      }
      idx = start;
    }
  }
}

// 4. Shader Uniform Declaration <-> JS Uniform Alignment Check
const THREE_BUILTIN_UNIFORMS = new Set([
  'modelMatrix', 'modelViewMatrix', 'projectionMatrix', 'viewMatrix', 'normalMatrix', 'cameraPosition',
  'diffuse', 'opacity', 'roughness', 'metalness', 'map', 'alphaTest',
]);
for (const file of jsFiles) {
  const code = fs.readFileSync(file, 'utf8');
  const declaredUniforms = new Set();
  for (const m of code.matchAll(/uniform\s+(?:float|int|vec2|vec3|vec4|mat3|mat4|sampler2D)\s+([a-zA-Z0-9_]+)\s*(?:\[[^\]]+\])?\s*;/g)) {
    if (!THREE_BUILTIN_UNIFORMS.has(m[1])) declaredUniforms.add(m[1]);
  }
  // Strip comments, uniform declarations, JS object keys (uName:), and JS property accesses (.uName)
  const strippedForUniformReads = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/uniform\s+(?:float|int|vec2|vec3|vec4|mat3|mat4|sampler2D)\s+[a-zA-Z0-9_]+\s*(?:\[[^\]]+\])?\s*;/g, '')
    .replace(/\.[a-zA-Z0-9_]+/g, '')
    .replace(/\b[a-zA-Z0-9_]+\s*:/g, '');
  for (const uName of declaredUniforms) {
    const hasJsBinding = new RegExp(`\\b${uName}\\s*:`).test(code);
    if (!hasJsBinding) {
      errors.push(`[Uniform Align] GLSL uniform '${uName}' in ${relPath(file)} has no matching JS binding`);
    }
    if (!new RegExp(`\\b${uName}\\b`).test(strippedForUniformReads)) {
      errors.push(`[Dead Uniform] GLSL uniform '${uName}' in ${relPath(file)} is declared but never read in shader code`);
    }
  }
}

// 5. DOM ID Integrity & Accessibility Viewport Check
const indexPath = path.join(ROOT, 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
for (const file of jsFiles) {
  const code = fs.readFileSync(file, 'utf8');
  for (const m of code.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    if (!htmlIds.has(m[1])) {
      errors.push(`[DOM ID] '#${m[1]}' referenced in ${relPath(file)} not found in index.html`);
    }
  }
}

const viewportMeta = html.match(/<meta[^>]*name=["']viewport["'][^>]*>/i)?.[0] || '';
if (!viewportMeta) {
  errors.push('[A11y Viewport] Missing <meta name="viewport"> in index.html');
} else if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/i.test(viewportMeta)) {
  errors.push(`[A11y Viewport] Disabling pinch zoom is forbidden: ${viewportMeta}`);
}

// 6. Hard Engineering Constraints (no localStorage, no self-init TDZ, no hot-path THREE allocations)
for (const file of jsFiles) {
  const code = fs.readFileSync(file, 'utf8');
  const codeNoComments = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  if (/\b(?:localStorage|sessionStorage)\b/.test(codeNoComments)) {
    errors.push(`[Storage Ban] localStorage/sessionStorage found in ${relPath(file)}`);
  }
  for (const m of code.matchAll(/\b(?:const|let)\s+([A-Za-z0-9_]+)\s*=\s*\1\s*;/g)) {
    errors.push(`[TDZ Bug] Self-initialized variable '${m[1]}' in ${relPath(file)}`);
  }
  for (const hotMatch of code.matchAll(/function\s+(?:update|animate|renderReflection)\s*\([^)]*\)\s*\{([\s\S]*?)\n  \}/g)) {
    const body = hotMatch[1];
    if (/new\s+THREE\.(?:Vector2|Vector3|Vector4|Matrix4|Quaternion|Color|Euler)\b|\.clone\(\)|new\s+Array\(|=\s*\[\s*\]/.test(body)) {
      errors.push(`[Hot-Path Alloc] Per-frame allocation inside update/animate/renderReflection in ${relPath(file)}`);
    }
  }
}

console.log(`Checked ${jsFiles.length} ES modules + index.html.`);
if (warnings.length) {
  console.warn('\nWarnings:');
  for (const w of warnings) console.warn('  !', w);
}
if (errors.length) {
  console.error('\nQuality Gate FAILED:');
  for (const e of errors) console.error('  ✗', e);
  process.exit(1);
}
console.log('✓ All static quality gates passed (Syntax, ESM, GLSL pow() NaN, Uniforms, DOM IDs, A11y, Constraints).');
