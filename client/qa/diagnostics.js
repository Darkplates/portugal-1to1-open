const failureLine = /\bERROR\b|\bX4000\b/i;

function lineNumber(line) {
  const number = line.match(/\b\d+:(\d+)(?:\b|\()/)?.[1] ??
    line.match(/\b\d+\((\d+)\)/)?.[1];
  return Number(number) || null;
}

export function parseProgramLogs({ linked, validated, logs }) {
  for (const { stage, log, source = '' } of logs) {
    const message = (log ?? '').split(/\r?\n/).map(line => line.trim()).find(line => failureLine.test(line));
    if (!message) continue;
    const line = lineNumber(message);
    const lines = (source ?? '').split('\n');
    const context = line && line <= lines.length ? lines.slice(Math.max(0, line - 3), line + 2)
      .map((text, index) => ({ line: Math.max(1, line - 2) + index, text })) : [];
    return { stage, message, line, context };
  }
  if (linked && validated) return null;
  const first = logs.find(({ log }) => log?.trim());
  return {
    stage: first?.stage ?? 'program',
    message: first?.log.trim().split('\n')[0] ?? (linked ? 'VALIDATE_STATUS is false' : 'LINK_STATUS is false'),
    line: null, context: [],
  };
}

function defines(source) {
  return [...new Set([...source.matchAll(/^\s*#define[ \t]+([^\r\n]+)/gm)].map(match => match[1].trim()))];
}

function validate(gl, program, samplers) {
  // Mixed sampler types all default to texture unit zero immediately after link.
  // Give each type a distinct unit for validation, then restore the link defaults.
  const units = new Map(), bindings = [];
  for (let i = 0, count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!samplers.has(info.type)) continue;
    if (!units.has(info.type)) units.set(info.type, units.size);
    const location = gl.getUniformLocation(program, info.name);
    if (location !== null) bindings.push({ location, size: info.size, unit: units.get(info.type) });
  }
  const previous = gl.getParameter(gl.CURRENT_PROGRAM);
  if (units.size > 1) gl.useProgram(program);
  try {
    if (units.size > 1) for (const { location, size, unit } of bindings) {
      gl.uniform1iv(location, new Int32Array(size).fill(unit));
    }
    gl.validateProgram(program);
    return gl.getProgramParameter(program, gl.VALIDATE_STATUS);
  } finally {
    if (units.size > 1) {
      for (const { location, size } of bindings) gl.uniform1iv(location, new Int32Array(size));
      gl.useProgram(previous);
    }
  }
}

export function watchPrograms(renderer, onProgram) {
  const gl = renderer.getContext();
  const samplers = new Set([
    gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY,
    gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW, gl.INT_SAMPLER_2D, gl.INT_SAMPLER_3D,
    gl.INT_SAMPLER_CUBE, gl.INT_SAMPLER_2D_ARRAY, gl.UNSIGNED_INT_SAMPLER_2D,
    gl.UNSIGNED_INT_SAMPLER_3D, gl.UNSIGNED_INT_SAMPLER_CUBE, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY,
  ]);
  const linkProgram = gl.linkProgram;
  const renderBufferDirect = renderer.renderBufferDirect;
  const records = new WeakMap();
  let active;
  function withMaterial(name, material, callback) {
    const previous = active;
    active = { name, material };
    try {
      const result = callback();
      const record = records.get(renderer.properties.get(material).currentProgram?.program);
      if (record) onProgram(record, name);
      return result;
    } finally { active = previous; }
  }
  gl.linkProgram = function (program) {
    linkProgram.call(gl, program);
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
    const programLog = gl.getProgramInfoLog(program);
    const shaders = gl.getAttachedShaders(program) ?? [];
    const logs = shaders.map(shader => ({
      stage: gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.VERTEX_SHADER ? 'vertex' : 'fragment',
      log: gl.getShaderInfoLog(shader),
    }));
    const validated = linked && validate(gl, program, samplers);
    const validationLog = gl.getProgramInfoLog(program);
    logs.push({ stage: 'program', log: programLog }, { stage: 'validation', log: validationLog });
    const relevant = !linked || !validated || logs.some(entry => failureLine.test(entry.log ?? ''));
    if (relevant) shaders.forEach((shader, i) => { logs[i].source = gl.getShaderSource(shader); });
    const error = parseProgramLogs({ linked, validated, logs });
    const record = {
      linked, validated, error,
      material: active?.material.name || active?.name || active?.material.type || 'Three.js internal program',
      defines: error ? {
        material: { ...active?.material.defines },
        vertex: defines(logs.find(log => log.stage === 'vertex')?.source ?? ''),
        fragment: defines(logs.find(log => log.stage === 'fragment')?.source ?? ''),
      } : undefined,
    };
    records.set(program, record);
    onProgram(record, active?.name);
  };
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    return withMaterial(object.userData.meshKey || object.name || material.name, material,
      () => renderBufferDirect.call(this, camera, scene, geometry, material, object, group));
  };
  return {
    withMaterial,
    close() { gl.linkProgram = linkProgram; renderer.renderBufferDirect = renderBufferDirect; },
  };
}
