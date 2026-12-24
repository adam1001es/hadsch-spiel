import * as THREE from 'three';

// Wasser ohne Texturen: feine Wellen als berechnete Normalen (Brunnen, Meer). waves > 0 hebt/senkt die Fläche (Meer),
// waveY(x, z, t) liefert dieselbe Höhe für Boote. Spiegelung kommt aus dem Umgebungslicht.
const W = [[0.035, 0.021, 0.9, 0.55], [-0.026, 0.047, 1.15, 0.35], [0.083, -0.061, 1.7, 0.16], [-0.12, -0.1, 2.3, 0.07]]; // [kx, kz, Tempo, Höhe]
export function waveY(x, z, t, amp = 1) { let y = 0; for (const [kx, kz, w, a] of W) y += Math.sin(x * kx + z * kz + t * w) * a; return y * amp; }

export function waterMaterial({ color = 0x2f8fa3, deep = null, scale = 1, waves = 0, opacity = 1, rough = 0.12, foam = null, calm = null, glsl = '' } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.1, transparent: opacity < 1, opacity, envMapIntensity: 1.6 });
  const u = { uT: { value: 0 }, uS: { value: scale }, uAmp: { value: waves }, uDeep: { value: new THREE.Color(deep ?? color) } };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uAmp; varying vec3 vWp; varying float vH;\n' + glsl)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz; float hh = 0.0;
        ${W.map(([kx, kz, w, a]) => `hh += sin(wp0.x * ${kx.toFixed(4)} + wp0.z * ${kz.toFixed(4)} + uT * ${w.toFixed(3)}) * ${a.toFixed(3)};`).join('\n')}
        ${calm ? `hh *= ${calm};` : ''}
        transformed.y += hh * uAmp; vWp = wp0; vH = hh;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uT, uS, uAmp; uniform vec3 uDeep; varying vec3 vWp; varying float vH;
      ${glsl}
      vec2 rip(vec2 p, float t) { vec2 g = vec2(0.0); float a = 1.0; for (int i = 0; i < 5; i++) { float an = float(i) * 1.9 + 0.4; vec2 d = vec2(cos(an), sin(an)); float f = 1.3 * pow(1.75, float(i)); g += d * cos(dot(p, d) * f + t * (1.0 + float(i) * 0.45)) * a; a *= 0.66; } return g; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float fade = 1.0 / (1.0 + length(vViewPosition) * 0.02); // in der Ferne glatter (kein Flimmern)
          vec2 g = rip(vWp.xz * uS, uT) * 0.075 * fade; vec3 nW = normalize(vec3(-g.x, 1.0, -g.y)); normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${deep != null ? `{ float dK = ${foam ? foam.depth : '1.0'}; diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, clamp(dK, 0.0, 1.0));
          ${foam ? `float f = ${foam.line}; float n = sin(vWp.x * 0.9 + sin(vWp.z * 1.7 + uT) * 1.4) * 0.5 + 0.5; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), f * (0.35 + 0.65 * n)); ${foam.alpha ? `diffuseColor.a = ${foam.alpha};` : ''} diffuseColor.a = max(diffuseColor.a, f * 0.8);` : ''} }` : ''}
        ${waves ? `{ float far = 1.0 / (1.0 + length(vViewPosition) * 0.006); vec2 g2 = rip(vWp.xz * 0.16, uT * 0.55), g3 = rip(vWp.xz * 0.7 + g2 * 0.4, uT); // Wellenzeichnung und kleine Schaumkronen
          float w = g2.x * 0.5 + g2.y * 0.5; diffuseColor.rgb *= 1.0 + w * 0.2 * far + (g3.x + g3.y) * 0.075 * far; diffuseColor.rgb += vec3(0.02, 0.07, 0.08) * smoothstep(0.3, 1.6, w) * far; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.98, 1.0), smoothstep(1.35, 2.2, w + g3.x * 0.45) * 0.6 * far * smoothstep(0.2, 0.9, vH + 0.6)); }` : ''}
        diffuseColor.rgb += smoothstep(0.75, 1.15, vH) * uAmp * 0.12;`);
  };
  m.customProgramCacheKey = () => 'water' + (waves ? 'w' : '') + (deep != null ? 1 : 0) + JSON.stringify(foam || '') + (calm || '') + glsl;
  return m;
}
