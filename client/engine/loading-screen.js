// Drives the static loading screen in client/index.html. The screen paints from HTML and CSS alone (the
// bar creeps through the "game code" stage with a CSS animation); this module takes over when the game
// code has arrived, feeds the real boot signals into loading-progress.js and fades the screen out.
import {
  FADE_MS, createLoadingProgress, escapeAvailable, loadingReady, mapFraction, shaderFraction,
} from './loading-progress.js';

const INERT = Object.freeze({ active: false, enter() {}, update() {}, fail() {}, dismiss() {} });

// The scale the CSS creep animation has reached, so the scripted bar continues from where it is.
function paintedScale(view, fill) {
  try {
    const transform = view.getComputedStyle(fill).transform;
    if (!transform || transform === 'none') return 0;
    return new view.DOMMatrixReadOnly(transform).a || 0;
  } catch { return 0; }
}

export function createLoadingScreen(doc = globalThis.document) {
  const root = doc?.getElementById?.('loading-screen');
  const html = doc?.documentElement;
  // QA modes (manual=1, selftest=1) mark <html> from an inline <head> script before first paint.
  if (!root || !html || html.classList.contains('no-loading-screen') || html.classList.contains('loading-done')) {
    return INERT;
  }
  const view = doc.defaultView ?? globalThis;
  const clock = () => view.performance?.now() ?? Date.now();
  const fill = doc.getElementById('loading-fill');
  const bar = root.querySelector('[role="progressbar"]');
  const stageText = doc.getElementById('loading-stage');
  const percentText = doc.getElementById('loading-percent');
  const enterButton = doc.getElementById('loading-enter');
  const errorText = doc.getElementById('loading-error');
  const reduced = view.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const progress = createLoadingProgress({ now: clock(), initial: fill ? paintedScale(view, fill) : 0 });
  const seen = {};
  let signals = null, failed = false, leaving = false, frame = 0, shownPercent = -1, shownStage = '';
  // Clock time when the ground under the player first appeared; starts the nearby-build wait cap.
  let groundShownAt;
  root.classList.add('is-live');

  function render(now) {
    // A failed start freezes the bar where it stopped.
    const value = failed && !leaving ? progress.value : progress.tick(now);
    if (fill) fill.style.transform = `scaleX(${value.toFixed(4)})`;
    const percent = Math.floor(value * 100);
    if (percent !== shownPercent) {
      shownPercent = percent;
      if (percentText) percentText.textContent = `${percent}%`;
      bar?.setAttribute('aria-valuenow', String(percent));
    }
    if (!failed && stageText && shownStage !== progress.stage.label) {
      shownStage = progress.stage.label;
      stageText.textContent = shownStage;
    }
    if (enterButton?.hidden && escapeAvailable(0, now)) enterButton.hidden = false;
  }

  function loop() {
    frame = 0;
    if (leaving) return;
    const now = clock();
    if (!failed && signals && loadingReady(signals, { now, groundShownAt })) {
      progress.complete();
      dismiss();
    }
    render(now);
    if (!leaving) frame = view.requestAnimationFrame(loop);
  }

  function dismiss() {
    if (leaving) return;
    leaving = true;
    if (frame) view.cancelAnimationFrame(frame);
    progress.complete();
    render(clock() + 10_000);
    root.setAttribute('aria-busy', 'false');
    if (root.contains(doc.activeElement)) doc.activeElement.blur();
    html.classList.add('loading-leaving');
    view.setTimeout(() => {
      html.classList.add('loading-done');
      root.hidden = true;
    }, reduced ? 0 : FADE_MS);
  }

  enterButton?.addEventListener('click', dismiss);
  frame = view.requestAnimationFrame(loop);

  return {
    get active() { return !leaving; },
    enter(id) { progress.enter(id, clock()); },
    // programsPending: shader warm-up in progress; programs: compiler queue length; startup: world.stats().startup.
    update({ programsPending = false, programs, startup } = {}) {
      signals = { programsPending, startup };
      if (groundShownAt === undefined && startup?.firstVisibleL0Ms != null) groundShownAt = clock();
      if (progress.stage.id === 'shaders') {
        if (!programsPending) progress.enter('map', clock());
        else progress.measure(shaderFraction(programs, seen));
      }
      if (progress.stage.id === 'map') progress.measure(mapFraction(startup, seen));
    },
    fail(message) {
      failed = true;
      if (stageText) stageText.textContent = 'Could not start';
      if (errorText) {
        errorText.textContent = message;
        errorText.hidden = false;
      }
      root.classList.add('has-failed');
    },
    dismiss,
  };
}
