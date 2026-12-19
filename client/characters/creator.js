import { decodeAppearance, encodeAppearance, FACE_SHAPES, HAIR, HAIRSTYLES, OUTFITS, SKIN,
  normalizeAppearance, seededAppearance } from './appearance.js';

const hex = value => '#' + value.toString(16).padStart(6, '0');
const SKIN_OPTIONS = SKIN.map((color, i) => `Tone ${i + 1} · ${hex(color)}`);
const HAIR_COLORS = ['Black', 'Dark brown', 'Chestnut', 'Light brown', 'Blond', 'Auburn', 'Grey', 'Silver'];

export function mountCreator(parent, appearance, onChange) {
  const doc = parent.ownerDocument;
  const form = doc.createElement('form');
  form.className = 'character-creator';
  form.addEventListener('submit', event => event.preventDefault());
  const fields = new Map();
  let value = normalizeAppearance(appearance);

  function field(text, element) {
    const label = doc.createElement('label');
    const caption = doc.createElement('span');
    caption.textContent = text;
    label.append(caption, element);
    form.append(label);
    return label;
  }

  function range(key, text, min, max, display) {
    const input = doc.createElement('input');
    const meter = doc.createElement('output');
    input.type = 'range';
    Object.assign(input, { min, max, step: 1, name: key });
    const label = field(text, input);
    label.firstChild.append(meter);
    fields.set(key, { input, meter, display });
    input.addEventListener('input', () => change({ ...value, [key]: input.valueAsNumber }));
  }

  function select(key, text, options) {
    const input = doc.createElement('select');
    input.name = key;
    options.forEach((text, index) => {
      const option = doc.createElement('option');
      Object.assign(option, { value: index, textContent: text });
      if (key === 'skin') option.style.backgroundColor = hex(SKIN[index]);
      input.append(option);
    });
    field(text, input);
    fields.set(key, { input });
    input.addEventListener('change', () => change({ ...value, [key]: Number(input.value) }));
  }

  const preset = doc.createElement('input');
  Object.assign(preset, { type: 'number', name: 'preset', min: 0, max: 4095, step: 1, value: value.seed });
  const next = doc.createElement('button');
  Object.assign(next, { type: 'button', textContent: 'Next preset' });
  const presetRow = doc.createElement('div');
  presetRow.className = 'creator-preset';
  presetRow.append(preset, next);
  field('Preset seed', presetRow);
  preset.addEventListener('change', () => {
    const seed = Number.isFinite(preset.valueAsNumber) ? Math.min(4095, Math.max(0, Math.round(preset.valueAsNumber))) : 25;
    change(seededAppearance(seed));
  });
  next.addEventListener('click', () => {
    const seed = (Number(preset.value) + 1) % 4096;
    preset.value = seed;
    change(seededAppearance(seed));
  });

  range('height', 'Height', 145, 208, n => `${n} cm`);
  range('build', 'Build', 0, 31, n => `${Math.round(n / 31 * 100)}%`);
  range('frame', 'Body frame', 0, 15, n => n < 6 ? 'Feminine' : n > 9 ? 'Masculine' : 'Balanced');
  range('age', 'Age', 0, 31, n => `${18 + 2 * n} years`);
  select('face', 'Face shape', FACE_SHAPES);
  select('skin', 'Skin tone', SKIN_OPTIONS);
  select('hair', 'Hair style', HAIRSTYLES);
  select('hairColor', 'Hair colour', HAIR_COLORS);
  select('outfit', 'Outfit', OUTFITS.map(outfit => outfit.name));

  const code = doc.createElement('input');
  Object.assign(code, { type: 'text', name: 'appearance', maxLength: 10, spellcheck: false, autocomplete: 'off' });
  field('Appearance code', code);
  code.addEventListener('change', () => {
    const decoded = decodeAppearance(code.value.trim());
    code.setCustomValidity(decoded ? '' : 'Enter a valid ten-character appearance code.');
    if (decoded) {
      preset.value = decoded.seed;
      change(decoded);
    } else code.reportValidity();
  });
  code.addEventListener('input', () => code.setCustomValidity(''));

  function render() {
    for (const [key, { input, meter, display }] of fields) {
      input.value = value[key];
      if (meter) meter.value = display(value[key]);
    }
    code.value = encodeAppearance(value);
    code.setCustomValidity('');
  }

  function change(updated) {
    value = normalizeAppearance(updated);
    render();
    onChange?.(value, code.value);
  }

  render();
  parent.append(form);
  return {
    setAppearance(updated) { value = normalizeAppearance(updated); preset.value = value.seed; render(); },
    dispose() { form.remove(); },
  };
}
