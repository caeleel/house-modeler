// How surfaces take light: changes to the programs of three.js, glass, white balance
import * as THREE from 'three';
import { gleam, gleaming } from './gleam.js';
import { mir, polish } from './mirror.js';
import { mark } from './plants.js';

// soft light comes from the grids (as three's light map); reflections are a plain sky, dimmed to the light at that spot so rooms do not mirror a sky they cannot see
const LIT = THREE.ShaderChunk.lights_fragment_maps
  .replace(/iblIrradiance \+= .*;/, '')
  .replace(/$/, '\n#ifdef GLAZED\nradiance *= sGlint;\n#endif\n')
  .replace('= lightMapTexel.rgb', '= ( vLent.g > 0. ? vLent : lightMapTexel.rgb )')
  .replace('irradiance += lightMapIrradiance;', 'irradiance += max( lightMapIrradiance, fill );')
  .replace(
    /radiance \+= getIBLRadiance\((.*)\);/g,
    (m, a) =>
      `\n#ifdef USE_LIGHTMAP\nradiance += getIBLRadiance(${a}) * dot( lightMapIrradiance, vec3( .106 ) );\n#else\nradiance += getIBLRadiance(${a});\n#endif\n`,
  );
for (const k of ['color_pars_vertex', 'color_pars_fragment'])
  THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(/varying vec/g, 'centroid varying vec'); // the shade of folds, read inside each triangle: past the edge of a thin one it ran on into black specks
// a pixel that a spotlight does not reach, outside its cone or turned away from it, skips that light's shadow and shine: the answer is 0 anyway, and with several garden lights working it out for every leaf made the view slow at night. Leaves let light through (BOTH_SIDES), so for them only the cone counts
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  /(getSpotLightInfo\([^;]*;)([\s\S]*?)(RE_Direct\([^;]*;)/,
  (m, info, body, shine) => `${info}
		#ifndef BOTH_SIDES
		directLight.visible = directLight.visible && dot( geometryNormal, directLight.direction ) > 0.0;
		#endif
		if ( directLight.visible ) {${body}${shine}
		}`,
);
export const white = { value: new THREE.Vector3(1, 1, 1) },
  fill = { value: new THREE.Vector3() }, // fill: a little sky in every corner while the roof is off in Overview
  WB = '#ifdef TONE_MAPPING\ngl_FragColor.rgb *= white;\n#endif\n#include <tonemapping_fragment>'; // white balance, on screen but not while metering
// white balance: how much to multiply red, green and blue with against light of color c, at strength p. Very warm light would take red under .7 or blue over 1.6: then all three are balanced less, together. Limiting each by itself left green alone, and everything looked olive. The same in render/photo.swift
export const balance = (c, p) => {
  const at = p => {
      const g = c.map(v => v ** -p),
        n = g[0] * 0.21 + g[1] * 0.72 + g[2] * 0.07;
      return g.map(v => v / n);
    },
    ok = g => g.every(v => v >= 0.7 && v <= 1.6) && g[1] <= g[0] * 1.3;
  /* wood all around makes the light seem redder than it is: more green than that and white things turn green */ let g =
    at(p);
  if (ok(g)) return g;
  let a = 0,
    b = p;
  for (let i = 0; i < 12; i++) {
    const m = (a + b) / 2;
    if (ok(at(m))) a = m;
    else b = m;
  }
  return at(a);
};
// clear glass, as of a thin tumbler (material `clear`): see-through where one looks straight at it, only its edges, seen at a slant, draw a line
// colored glass: it multiplies what is behind it by its color, more so where one looks along it, as through a thicker layer
export const stainedGlass = (o, m) => {
  const was = o.onBeforeCompile,
    c = new THREE.Color(m.color).convertLinearToSRGB(),
    T = [c.r, c.g, c.b].map(v => (1 + (v - 1) * m.stain).toFixed(4));
  o.color.set(m.color);
  Object.assign(o, {
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    toneMapped: false,
  });
  o.onBeforeCompile = (s, r) => {
    was(s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <dithering_fragment>',
      x =>
        `${x}\ngl_FragColor = vec4(pow(vec3(${T}), vec3(1. / max(.35, abs(dot(normalize(vViewPosition), normalize(normal)))))), 1.);`,
    );
  };
  o.customProgramCacheKey = () => `stained ${T}`;
  return o;
};
export const clearGlass = o => {
  const was = o.onBeforeCompile;
  o.onBeforeCompile = s => {
    was(s);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      m =>
        `diffuseColor.a = mix(diffuseColor.a, .55, pow(1. - min(1., abs(dot(normalize(vViewPosition), normalize(normal)))), 3.5));\n${m}`,
    );
  };
  o.customProgramCacheKey = () => 'clear';
  return o;
};
// shade: what the pencil view (pencil.js) reads in the picture's alpha: 1.25 = a lampshade or something fluffy, such as a towel, which get the lightest lines, 1.6 = other cloth
export const lit = (o, x, shade, shiny, metal) => {
  const pol = shiny ? polish(shiny) : null;
  o.onBeforeCompile = s => {
    s.uniforms.white = white;
    s.uniforms.fill = fill;
    /* `lent`: light of a new piece until it has its own, see `borrow`. Pieces without it read 0 there */ s.vertexShader =
      'attribute vec3 lent; varying vec3 vLent;\n' +
      s.vertexShader.replace('#include <uv_vertex>', m => `${m}\nvLent = lent;`);
    if (x) {
      Object.assign(s.uniforms, x.uniforms);
      s.fragmentShader = s.fragmentShader
        .replace('#include <map_pars_fragment>', m => `${m}\n${x.head}`)
        .replace('#include <map_fragment>', () => x.map)
        .replace('#include <normal_fragment_maps>', () => x.normal)
        .replace('#include <roughnessmap_fragment>', m => `${m}\n${x.rough}`);
    }
    s.uniforms.mark = mark;
    if (pol) {
      Object.assign(s.uniforms, mir);
      s.fragmentShader =
        pol.head + s.fragmentShader.replace('#include <aomap_fragment>', m => `${pol.code}\n${m}`);
    }
    if (metal) {
      Object.assign(s.uniforms, gleam);
      s.fragmentShader = s.fragmentShader.replace(
        '#include <common>',
        m => `${m}\n${gleaming.head}`,
      );
    }
    s.fragmentShader =
      'uniform vec3 white, fill; uniform float mark; varying vec3 vLent;\n' +
      s.fragmentShader
        .replace('#include <lights_fragment_maps>', () => LIT + (metal ? gleaming.code : ''))
        .replace(
          '#include <tonemapping_fragment>',
          shade
            ? `if (mark > ${shade === 'lawn' ? 1.5 : 0.5}) gl_FragColor.a = ${shade === 'lawn' ? 0.9 : shade};\n${WB}`
            : WB,
        );
  };
  o.customProgramCacheKey = () =>
    'lit' +
    (shade ? ` shade ${shade}` : '') +
    (shiny ? ` polished ${shiny}` : '') +
    (metal ? ' gleam' : '') +
    (x?.key || '');
  return o;
};
