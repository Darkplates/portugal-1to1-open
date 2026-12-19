import { atlasTexture, makeCanvas } from './azulejo.js';

const faces = {
  gilt: ['#44362a', '#f7d58a', '#c09450', 'serif'],
  shopEnamel: ['#173d50', '#fff4db', '#d2d7cd', 'serif'],
  villagePaint: ['#614635', '#fff1cb', '#b49a67', 'serif'],
  villageEnamel: ['#244967', '#fff7df', '#efe4bf', 'serif'],
  painted: ['#354a48', '#f7eedc', '#354a48', 'sans-serif'],
  lisbon: ['#f1efe6', '#1d427d', '#2b5790', 'serif'],
  granite: ['#b2a495', '#292826', '#7d756b', 'serif'],
  enamel: ['#294e68', '#f7eedc', '#d2d7d2', 'sans-serif'],
  number: ['#f1efe6', '#254d83', '#325b90', 'serif'],
  heritage: ['#3b4540', '#f4e3b1', '#b69b6b', 'serif'],
  deco: ['#272f36', '#f0d7ae', '#c19e69', 'sans-serif'],
  modern: ['#e7e1d3', '#252e32', '#bcb1a3', 'sans-serif'],
  post: ['#ad2f24', '#fff5df', '#e4bcaa', 'sans-serif'],
  atm: ['#273d53', '#f8f2d9', '#a7bcca', 'sans-serif'],
  menu: ['#343d35', '#efe4cd', '#b69c7b', 'serif'],
  manhole: ['#565651', '#c7bda6', '#848179', 'sans-serif'],
};

function letter(ctx, title, family, size, maxWidth, x, y, weight) {
  ctx.font = `${weight} ${size}px ${family}`;
  const actual = ctx.measureText(title).width;
  if (actual > maxWidth) ctx.font = `${weight} ${Math.max(4, size * maxWidth / actual)}px ${family}`;
  ctx.fillText(title, x, y, maxWidth);
}

function paint(ctx, item, x, y, w, h) {
  const { theme } = item;
  const [ground, ink, border, family] = faces[theme] ?? faces.modern;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.fillStyle = (theme === 'painted' || theme === 'villagePaint' || theme === 'gilt') && Number.isInteger(item.paint)
    ? '#' + item.paint.toString(16).padStart(6, '0') : ground;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = Math.max(1, h * .055);
  const margin = Math.max(2, h * .083);
  if (theme === 'gilt' || theme === 'shopEnamel') {
    ctx.lineWidth = Math.max(.8,h*.032);
    ctx.strokeRect(margin,margin,w-margin*2,h-margin*2);
    ctx.fillStyle = border;
    for (const x of [.027,.973]) {
      ctx.fillRect(x*w-.7,h*.33,1.4,h*.34);
      ctx.fillRect(x*w-h*.11,h*.46,h*.22,h*.08);
    }
  } else if (theme === 'villageEnamel') {
    ctx.lineWidth = Math.max(1, h*.027);
    ctx.strokeRect(margin*.68, margin*.68, w-margin*1.36, h-margin*1.36);
    for (const x of [.05,.95]) for (const y of [.2,.8]) {
      ctx.fillStyle = '#b0b7ad';
      ctx.fillRect(x*w-1,y*h-1,2,2);
    }
  } else if (theme === 'villagePaint') {
    ctx.fillStyle = border;
    for (const y of [.13,.85]) ctx.fillRect(w*.08,y*h,w*.84,h*.018);
  } else if (theme !== 'painted') {
    ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);
    ctx.lineWidth *= .36;
    ctx.strokeRect(margin * 1.63, margin * 1.63, w - margin * 3.26, h - margin * 3.26);
  }
  if (theme === 'lisbon') {
    ctx.fillStyle = '#36568129';
    for (let i = 1; i < 3; i++) ctx.fillRect(w * i / 3, 0, .7, h);
  } else if (theme === 'granite' || theme === 'manhole') {
    ctx.fillStyle = theme === 'granite' ? '#3d362633' : '#211f1a33';
    for (let i = 0; i < w; i++) {
      ctx.fillRect((i * 193) % w, (i * i * 19) % h, i % 3 + .3, i % 2 + .35);
    }
  }
  if (item.neutral) {
    ctx.restore();
    return;
  }
  const title = String(item.title).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 150);
  const subtitle = String(item.subtitle ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 120);
  const upper = ['gilt','shopEnamel','villageEnamel','lisbon','enamel','granite','deco','manhole'].includes(theme);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  const singleHeight = theme === 'menu' ? .22 : .53;
  if (theme === 'gilt') {
    ctx.fillStyle = '#704621';
    letter(ctx,title.toLocaleUpperCase('pt-PT'),family,h*singleHeight,w-margin*5,w/2+.5,h*.53+1,'bold');
    ctx.fillStyle = ink;
  }
  letter(ctx, upper ? title.toLocaleUpperCase('pt-PT') : title, family, h * (subtitle ? singleHeight * .74 : singleHeight),
    w - margin * 5, w / 2, h * (subtitle ? .40 : .53), 'bold');
  if (subtitle) letter(ctx, subtitle.toLocaleUpperCase('pt-PT'), 'sans-serif', h * (theme === 'menu' ? .095 : .175),
    w - margin * 4, w / 2, h * .70, 'normal');
  ctx.restore();
}

export function createTextAtlas(THREE, items, cell, canvasFactory = makeCanvas) {
  const columns = Math.min(9, Math.max(1, Math.ceil(Math.sqrt(items.length))));
  const rows = Math.max(1, Math.ceil(items.length / columns));
  const cellH = Math.round(cell * .64);
  const width = columns * cell, height = rows * cellH;
  const canvas = canvasFactory(width, height);
  const ctx = canvas.getContext('2d');
  const rects = new Float32Array(items.length * 4);
  items.forEach((item, i) => {
    const x = i % columns * cell + 2, y = Math.floor(i / columns) * cellH + 2;
    const ratio = item.w / item.height;
    const w = Math.max(16, Math.floor(Math.min(cell - 4, (cellH - 4) * ratio)));
    const h = Math.max(16, Math.floor(Math.min(cellH - 4, (cell - 4) / ratio)));
    paint(ctx, item, x, y, w, h);
    rects.set([(x + .5) / width, 1 - (y + h - .5) / height, (x + w - .5) / width, 1 - (y + .5) / height], i * 4);
  });
  return { texture: atlasTexture(THREE, canvas), rects };
}

export function patchTextMaterial(material, night = { value: 0 }) {
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.();
  material.onBeforeCompile = function (shader, renderer) {
    previous?.call(this, shader, renderer);
    shader.uniforms ??= {};
    shader.uniforms.uFasciaNight = night;
    shader.fragmentShader = 'varying float vFascia;\nuniform float uFasciaNight;\n' + shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.078,0.066,0.049) * vFascia * uFasciaNight;`);
    shader.vertexShader = shader.vertexShader.replace('#include <uv_pars_vertex>',
      '#include <uv_pars_vertex>\nattribute vec4 aDecorRect;\nattribute float aDecorFascia;\nvarying float vFascia;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
vFascia = aDecorFascia;
#ifdef USE_MAP
  vMapUv = mix(aDecorRect.xy, aDecorRect.zw, vMapUv);
#endif`);
  };
  material.customProgramCacheKey = () => `${previousKey ?? ''}|decor-text-v2`;
}
