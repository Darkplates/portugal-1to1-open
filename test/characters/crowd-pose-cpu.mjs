import { crowdVertex } from '../../client/life/crowd-shader.js';

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mod = (x, y) => x - y * Math.floor(x / y);
const vector = (length, a, b, c) => {
  if (Array.isArray(a)) return b === undefined ? a.slice() : [a[0], a[1], b];
  if (b === undefined) return length === 2 ? [a, a] : [a, a, a];
  return length === 2 ? [a, b] : Array.isArray(b) ? [a, b[0], b[1]] : [a, b, c];
};
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const normalize = a => {
  const length = Math.sqrt(dot(a, a));
  return a.map(x => length === 0 ? 0 : x / length);
};
const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a * (1 - t) + b * t;
const components = 'xyzw';
const swizzle = (a, ...indices) => indices.map(index => a[index]);
const setSwizzle = (a, mask, b) => {
  for (let i = 0; i < mask.length; i++) a[components.indexOf(mask[i])] = b[i];
};
const vectorOp = (a, b, op) => Array.isArray(a)
  ? a.map((value, i) => op(value, Array.isArray(b) ? b[i] : b))
  : b.map(value => op(a, value));

const precedence = ['||', '&&', '== !=', '< <= > >=', '+ -', '* /']
  .flatMap((ops, i) => ops.split(' ').map(op => [op, i + 1]));
const rank = new Map(precedence);
const types = { void: 0, bool: 1, float: 1, vec2: 2, vec3: 3, vec4: 4 };
const builtins = {
  clamp, smoothstep, mod, dot, normalize, mix, vector, swizzle, setSwizzle, vectorOp,
  ...Object.fromEntries(['abs', 'cos', 'floor', 'max', 'min', 'sign', 'sin', 'sqrt'].map(name => [name, Math[name]])),
  fract: x => x - Math.floor(x),
};

// Compile the position path of the production GLSL to CPU expressions. The
// fixture supports the small subset used by this shader and rejects new syntax.
// Attributes enter as Float32 values, and arithmetic runs at JS precision.
export function compileCrowdPose(source = crowdVertex, venue = false) {
  const code = source.replace(/\/\/[^\n]*|^\s*(?:attribute|uniform)\s+[^;]+;/gm, '')
    .replace(/#ifdef LIFE_VENUE([\s\S]*?)#endif/g, (_, body) => venue ? body : '')
    .replace(/^\s*n(?:\s*=|\.).*;[ \t]*$/gm, '');
  const tokens = code.match(/\d+(?:\.\d*)?(?:e[+-]?\d+)?|\w+|\|\||&&|[+*\-<>=!]=|[^\s]/gi);
  const fields = { lifePartData: 4, lifeWalk: 3, lifeLook: 4, lifeFeet: 4, lifeRain: 4,
    lifeUmbrellaOpen: 1, lifeCrowdTime: 1, position: 3 };
  const globals = new Map(Object.entries(fields));
  const functions = new Map(Object.keys(builtins).map(name => [name, 1]));
  let at = 0, variables = globals;
  const peek = () => tokens[at];
  const take = expected => {
    const token = tokens[at++];
    if (expected !== undefined && token !== expected) throw new Error(`Expected '${expected}', found '${token}'`);
    return token;
  };
  const is = token => peek() === token && Boolean(take());

  function expression(minimum = 0) {
    const token = take();
    let node;
    if (token === '(') {
      node = expression();
      take(')');
    } else if (['!', '+', '-'].includes(token)) {
      const { js, size } = expression(7);
      node = { js: size > 1 ? `(${js}).map(v=>${token}v)` : `(${token}(${js}))`, size };
    } else if (is('(')) {
      const args = [];
      if (peek() !== ')') do { args.push(expression()); } while (is(','));
      take(')');
      const joined = args.map(arg => arg.js).join(',');
      const size = types[token] ?? (token === 'normalize' || token === 'mix' ? args[0].size : functions.get(token));
      if (!size || token === 'vec4' || token === 'bool') throw new Error(`Unsupported GLSL call: ${token}`);
      node = { js: types[token] > 1 ? `vector(${size},${joined})`
        : token === 'float' ? `Number(${joined})` : `${token}(${joined})`, size };
    } else {
      const size = variables.get(token) ?? (/^(?:\d|true$|false$)/.test(token) ? 1 : 0);
      if (!size) throw new Error(`Unsupported GLSL value: ${token}`);
      node = { js: token, size };
    }
    if (is('.')) {
      const mask = take(), base = node.js;
      if (!/^[xyzw]{1,4}$/.test(mask) || node.size === 1) throw new Error(`Unsupported GLSL swizzle: ${mask}`);
      const indices = Array.from(mask, key => components.indexOf(key));
      node = mask.length === 1 ? { js: `${base}[${indices[0]}]`, size: 1 }
        : { js: mask.length === 2 ? `[(${base})[${indices[0]}],(${base})[${indices[1]}]]`
          : `swizzle(${base},${indices.join(',')})`, size: mask.length, base, mask };
    }
    while ((rank.get(peek()) ?? 0) > minimum) {
      const op = take(), right = expression(rank.get(op)), size = Math.max(node.size, right.size);
      node = { js: size > 1 ? `vectorOp(${node.js},${right.js},(a,b)=>a${op}b)`
        : `(${node.js} ${op} ${right.js})`, size };
    }
    if (minimum === 0 && is('?')) {
      const yes = expression();
      take(':');
      const no = expression();
      node = { js: `(${node.js}?${yes.js}:${no.js})`, size: yes.size };
    }
    return node;
  }

  function statement() {
    if (is('{')) {
      const outer = variables;
      variables = new Map(outer);
      let js = '{';
      while (!is('}')) js += statement();
      variables = outer;
      return js + '}';
    }
    if (is('if')) {
      take('(');
      const condition = expression().js;
      take(')');
      return `if(${condition})${statement()}` + (is('else') ? `else ${statement()}` : '');
    }
    if (is('return')) {
      const result = peek() === ';' ? 'transformed' : expression().js;
      take(';');
      return `return ${result};`;
    }
    is('const');
    if (Object.hasOwn(types, peek())) {
      const size = types[take()], declarations = [];
      do {
        const name = take();
        variables.set(name, size);
        declarations.push(name + (is('=') ? '=' + expression().js : ''));
      } while (is(','));
      take(';');
      return `let ${declarations.join(',')};`;
    }
    const target = expression(), op = take(), right = expression();
    take(';');
    if (target.mask) {
      const value = op === '=' ? right.js : `vectorOp(${target.js},${right.js},(a,b)=>a${op[0]}b)`;
      return `setSwizzle(${target.base},'${target.mask}',${value});`;
    }
    if (target.size === 1 || op === '=') return `${target.js}${op}${right.js};`;
    return `${target.js}=vectorOp(${target.js},${right.js},(a,b)=>a${op[0]}b);`;
  }

  let js = '';
  while (at < tokens.length) {
    if (peek() === 'const') { js += statement(); continue; }
    const type = take(), name = take(), args = [];
    functions.set(name, types[type]);
    variables = new Map(globals);
    take('(');
    if (peek() !== ')') do {
      is('inout');
      const size = types[take()], arg = take();
      variables.set(arg, size);
      args.push(arg);
    } while (is(','));
    take(')');
    let body = statement();
    if (name === 'lifeDeform') body = `{const position = [transformed[0], transformed[1], transformed[2]];${body.slice(1, -1)}return transformed;}`;
    js += `function ${name}(${args.join(',')})${body}`;
    variables = globals;
  }
  const vertexArgs = ['lifePartData', 'position'];
  const instanceArgs = Object.keys(fields).filter(key => !vertexArgs.includes(key));
  const factory = new Function(...Object.keys(builtins), ...instanceArgs,
    `let lifePartData; ${js} return (position, part) => {lifePartData = part; return lifeDeform(position);};`);
  return pose => factory(...Object.values(builtins), ...instanceArgs.map(name => pose[name]));
}
