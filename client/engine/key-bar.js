// The slim key bar at the bottom of the screen. It is rebuilt only when the movement mode changes.
import { keyHints } from './key-hints.js';

const SVG = 'http://www.w3.org/2000/svg';
// A mouse outline; the wheel or the left button is filled in to show which is meant.
const MOUSE_PATHS = {
  click: ['M12 3.5v6', 'M6.5 9.5h11'],
  wheel: ['M12 6.5v3'],
};

function mouseIcon(kind) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon key-mouse key-mouse-${kind}`);
  svg.setAttribute('aria-hidden', 'true');
  const body = document.createElementNS(SVG, 'rect');
  for (const [name, value] of Object.entries({ x: 6.5, y: 3.5, width: 11, height: 17, rx: 5.5 })) body.setAttribute(name, value);
  svg.append(body);
  if (kind === 'click') {
    const button = document.createElementNS(SVG, 'path');
    button.setAttribute('d', 'M12 3.5v6h-5.5v-0.5a5.5 5.5 0 0 1 5.5-5.5z');
    button.setAttribute('class', 'key-mouse-fill');
    svg.append(button);
  }
  for (const d of MOUSE_PATHS[kind] ?? []) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export function createKeyBar(element) {
  if (!element || typeof document?.createElement !== 'function') return { show() {} };
  let shown;
  return {
    show(mode) {
      if (mode === shown) return;
      shown = mode;
      element.dataset.mode = mode;
      element.replaceChildren(...keyHints(mode).map(hint => {
        const item = document.createElement('li');
        item.className = `key-hint tier-${hint.tier}`;
        const keys = document.createElement('span');
        keys.className = 'key-hint-keys';
        if (hint.mouse) keys.append(mouseIcon(hint.mouse));
        for (const key of hint.keys ?? []) {
          const kbd = document.createElement('kbd');
          kbd.textContent = key;
          keys.append(kbd);
        }
        const label = document.createElement('span');
        label.className = 'key-hint-label';
        label.textContent = hint.mouse === 'click' ? `Click · ${hint.label}` : hint.mouse === 'wheel' ? `Wheel · ${hint.label}` : hint.label;
        item.append(keys, label);
        return item;
      }));
    },
  };
}
