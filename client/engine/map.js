import { LC, ROAD, TILE_SIZE } from '../../shared/enums.js';
import { project, unproject, zoneForLonLat } from '../../shared/geo.js';
import { FEATURED_PLACES } from './featured-places.js';
import { MapPlaceStore, MapTileStore, mapPoint, mapTileRequests, tileBoundsFor } from './map-data.js';
import { createMapPanel } from './map-panel.js';
import {
  MINI_DEFAULT, MINI_SCALES, REGIONS, WHEEL_STEP, ZOOM_STEP, fitView, formatCoordinates, formatDistance, haversine,
  nearestLabel, regionBounds, regionForZone, scaleBar, spotTitle, viewTransition, zoomAbout,
} from './map-view.js';
import { loadTile } from './tile-source.js';

const WATER = '#294954';
const LAND = '#8c9a7f';
const COLORS = {
  [LC.SEA]: WATER, [LC.WATER]: '#406775', [LC.BUILTUP]: '#b9a893', [LC.RESIDENTIAL]: '#b9a893',
  [LC.PLAZA]: '#c8b7a2', [LC.INDUSTRIAL]: '#a79589', [LC.GRASS]: '#8e9c71', [LC.PARK]: '#819d72',
  [LC.FARMLAND]: '#9f9e6d', [LC.VINEYARD]: '#9b9160', [LC.ORCHARD]: '#89976c', [LC.OLIVE_GROVE]: '#87946c',
  [LC.FOREST_MIXED]: '#627e65', [LC.FOREST_BROADLEAF]: '#668568', [LC.FOREST_CONIFER]: '#5e7860',
  [LC.EUCALYPTUS]: '#65806f', [LC.CORK_OAK]: '#79896b', [LC.SAND]: '#c2b58b', [LC.ROCK]: '#9f9c8b',
};
const ROAD_COLORS = { [ROAD.MOTORWAY]: '#edcb81', [ROAD.TRUNK]: '#dfbb81', [ROAD.PRIMARY]: '#d8cbb1' };
// The full map at its farthest zoom-out covers at most the 10 × 24 level-3 cells of the mainland; the store keeps
// more than the cap plus the mini-map's few tiles, so nothing is evicted while it is on screen.
const FULL_TILE_LIMIT = 288;
const STORE_CAPACITY = 360;
const PIN_HIT_PX = 18;
const OPEN_SCALE = 30;
const PLACE_SCALE = { city: 10, town: 8, coast: 10, nature: 14 };
// A chosen spot takes the name of the nearest place within this many metres (map-view.js spotTitle).
const NAME_REACH = 5_000;

function mapRaster({ n, cls }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d');
  // Fill adjacent cells of the same colour in a single draw.
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n;) {
      const color = cls[j * n + i];
      let end = i + 1;
      while (end < n && cls[j * n + end] === color) end++;
      ctx.fillStyle = COLORS[color] ?? LAND;
      ctx.fillRect(i, n - j - 1, end - i, 1);
      i = end;
    }
  }
  return canvas;
}

function drawPin(ctx, px, py) {
  ctx.save();
  ctx.fillStyle = 'rgb(0 0 0 / 30%)';
  ctx.beginPath();
  ctx.ellipse(px, py, 7, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(px, py);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-3, -8, -10, -12, -10, -21);
  ctx.arc(0, -21, 10, Math.PI, 0);
  ctx.bezierCurveTo(10, -12, 3, -8, 0, 0);
  ctx.closePath();
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#1c2630';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -21, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#1c2630';
  ctx.fill();
  ctx.restore();
}

function paintMap(canvas, view, requests, store, places, player, remotePlayers, mini, pin) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const pixelsX = Math.round(width * ratio), pixelsY = Math.round(height * ratio);
  if (canvas.width !== pixelsX || canvas.height !== pixelsY) {
    canvas.width = pixelsX;
    canvas.height = pixelsY;
  }
  const ctx = canvas.getContext('2d');
  const x = e => (e - view.e) / view.scale + width / 2;
  const y = n => (view.n - n) / view.scale + height / 2;
  ctx.setTransform(pixelsX / width, 0, 0, pixelsY / height, 0, 0);
  ctx.fillStyle = WATER;
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = view.scale > 200;
  for (const request of requests) {
    const tile = store.get(request.key);
    if (!tile) continue;
    const size = TILE_SIZE[request.level], dimension = size / view.scale;
    const left = x(request.x * size), top = y((request.y + 1) * size);
    const raster = tile.raster ??= mapRaster(tile.landcover);
    ctx.drawImage(raster, Math.floor(left), Math.floor(top),
      Math.floor(left + dimension) - Math.floor(left), Math.floor(top + dimension) - Math.floor(top));
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const cls of [ROAD.PRIMARY, ROAD.TRUNK, ROAD.MOTORWAY]) {
    if (view.scale > 400 && cls === ROAD.PRIMARY) continue;
    ctx.beginPath();
    for (const request of requests) {
      const tile = store.get(request.key);
      if (!tile) continue;
      const size = TILE_SIZE[request.level], left = x(request.x * size), bottom = y(request.y * size);
      for (const road of tile.roads) {
        if (road.cls !== cls) continue;
        const { pts } = road;
        ctx.moveTo(left + pts[0] / view.scale, bottom - pts[1] / view.scale);
        for (let i = 2; i < pts.length; i += 2) ctx.lineTo(left + pts[i] / view.scale, bottom - pts[i + 1] / view.scale);
      }
    }
    ctx.strokeStyle = ROAD_COLORS[cls];
    ctx.lineWidth = cls === ROAD.MOTORWAY ? (view.scale > 400 ? 1.2 : 2) : 1;
    ctx.stroke();
  }

  const occupied = [];
  ctx.textAlign = 'center';
  for (const place of places) {
    if (place.zone !== view.zone) continue;
    const px = x(place.e), py = y(place.n) - 7;
    if (px < 0 || px > width || py < 10 || py > height) continue;
    ctx.font = mini ? '600 10px system-ui' : place.featured ? '700 13px system-ui' : '600 12px system-ui';
    const half = ctx.measureText(place.name).width / 2 + 5;
    if (occupied.some(box => Math.abs(py - box.y) < 14 && Math.abs(px - box.x) < half + box.half)) continue;
    occupied.push({ x: px, y: py, half });
    if (!mini) {
      ctx.beginPath();
      ctx.arc(px, py + 7, place.featured ? 3 : 2, 0, Math.PI * 2);
      ctx.fillStyle = place.featured ? '#ffd166' : '#faf4db';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#213235';
      ctx.stroke();
    }
    ctx.strokeStyle = '#213235';
    ctx.lineWidth = 3;
    ctx.strokeText(place.name, px, py - (mini ? 0 : 2));
    ctx.fillStyle = place.featured ? '#fff1c2' : '#faf4db';
    ctx.fillText(place.name, px, py - (mini ? 0 : 2));
  }
  ctx.font = '600 12px system-ui';
  for (const peer of remotePlayers) {
    if (peer.zone !== view.zone) continue;
    ctx.beginPath();
    ctx.arc(x(peer.e), y(peer.n), 4, 0, Math.PI * 2);
    ctx.fillStyle = '#79e5d6';
    ctx.fill();
    ctx.strokeStyle = '#1a3534';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (!mini) {
      ctx.fillStyle = '#eefbec';
      ctx.fillText(peer.name, x(peer.e), y(peer.n) + 18);
    }
  }
  if (player.zone === view.zone) {
    const px = x(player.e), py = y(player.n);
    ctx.save();
    ctx.translate(px, py);
    if (!mini) {
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgb(94 194 255 / 22%)';
      ctx.fill();
      ctx.strokeStyle = 'rgb(94 194 255 / 70%)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.rotate(-player.yaw);
    const size = mini ? 1 : 1.25;
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fillStyle = '#fff6db';
    ctx.fill();
    ctx.strokeStyle = '#203b3e';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  if (pin && pin.zone === view.zone) drawPin(ctx, x(pin.e), y(pin.n));
}

const featuredLabels = FEATURED_PLACES.map(place => {
  const [e, n] = project(place.zone, place.lon, place.lat);
  return { name: place.name, e, n, zone: place.zone, featured: true };
});

/**
 * The map: the mini-map card in the HUD and the fast-travel dialog. `teleport(lat, lon, arrival)` performs the
 * travel ('walk' or 'fly' arrival) and returns truthy when the destination is accepted.
 */
export function createMap({ mock, player, world, places, peers, teleport }) {
  const byId = id => document.getElementById(id);
  const dialog = byId('map');
  const mini = byId('mini-map');
  const miniButton = byId('open-map');
  const miniScaleLabel = byId('mini-map-scale');
  const full = byId('full-map');
  const zone = byId('map-zone');
  const scaleLabel = byId('map-scale');
  const scaleBarElement = byId('map-scale-bar');
  const regionBar = byId('map-regions');
  const card = byId('map-card');
  const cardTitle = byId('map-card-title');
  const cardMeta = byId('map-card-meta');
  const cardDistance = byId('map-card-distance');
  const travelButton = byId('map-travel');
  const arrivalInputs = [...dialog.querySelectorAll('input[name="arrival"]')];
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let view, drag, frame = 0, closed = false, transition, pin, suppressClick = false, firstClickOnPin = false;
  let miniLevel = MINI_DEFAULT, arrivalChoice, lookup, tileBounds, boundsRequested = false, lastFullLabels = [];
  const store = new MapTileStore((request, signal) => loadTile({ ...request, mock }, signal), schedule, STORE_CAPACITY);
  const miniPlaces = mock ? null : new MapPlaceStore(schedule);
  const fullPlaces = mock ? null : new MapPlaceStore(schedule);
  const size = () => [full.clientWidth, full.clientHeight];

  function schedule() {
    if (!closed && !frame) frame = requestAnimationFrame(paint);
  }

  function labelSet() {
    return [...featuredLabels, ...lastFullLabels, ...places(), ...world.mapPlaces()];
  }

  function paint() {
    frame = 0;
    const open = view && dialog.open;
    if (open && transition) {
      const t = transition.duration ? (performance.now() - transition.start) / transition.duration : 1;
      view = transition.at(t);
      if (t >= 1) transition = undefined;
    }
    const local = { ...player, scale: MINI_SCALES[miniLevel] };
    const miniRequests = mapTileRequests(local, mini.clientWidth, mini.clientHeight);
    const [width, height] = size();
    const options = { bounds: tileBounds?.get(view?.zone), limit: FULL_TILE_LIMIT };
    // While the view moves, ask for the destination's tiles so they arrive with it; draw whatever is cached on the way.
    const fullRequests = open ? mapTileRequests(view, width, height, options) : [];
    const wanted = open && transition ? mapTileRequests(transition.target, width, height, options) : fullRequests;
    store.sync([...miniRequests, ...wanted]);
    const labels = [...places(), ...world.mapPlaces()];
    const players = [...peers()];
    const miniLabels = miniPlaces?.sync(local, mini.clientWidth, mini.clientHeight) ?? [];
    paintMap(mini, local, miniRequests, store, [...miniLabels, ...labels], player, players, true);
    if (miniScaleLabel) miniScaleLabel.textContent = scaleBar(local.scale, 60).label;
    if (!open) return;
    if (!transition) lastFullLabels = fullPlaces?.sync(view, width, height) ?? [];
    paintMap(full, view, fullRequests, store, [...featuredLabels, ...lastFullLabels, ...labels], player, players, false, pin);
    const bar = scaleBar(view.scale, 110);
    scaleLabel.textContent = bar.label;
    if (scaleBarElement) scaleBarElement.style.width = `${Math.round(bar.px)}px`;
    for (const button of regionBar.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.zone) === view.zone));
    }
    if (zone.value !== String(view.zone)) zone.value = String(view.zone);
    placeCard(width, height);
    if (transition) schedule();
  }

  // The card floats above the pin, or below it near the top edge, and stays inside the map.
  function placeCard(width, height) {
    if (!pin || pin.zone !== view.zone) {
      card.style.visibility = pin ? 'hidden' : '';
      return;
    }
    card.style.visibility = '';
    const px = (pin.e - view.e) / view.scale + width / 2, py = (view.n - pin.n) / view.scale + height / 2;
    const cardWidth = card.offsetWidth, cardHeight = card.offsetHeight, gap = 12;
    const left = Math.min(width - cardWidth - gap, Math.max(gap, px - cardWidth / 2));
    const above = py - 40 - cardHeight;
    const top = above >= gap ? above : Math.min(height - cardHeight - gap, py + 14);
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  function moveTo(target, animate = true) {
    const [width, height] = size();
    if (!view || target.zone !== view.zone) {
      // Projections differ between zones: cut to the whole island group (or the mainland), then glide in.
      view = fitView(target.zone, regionBounds(regionForZone(target.zone)), width, height);
      full.classList.remove('is-switching');
      void full.offsetWidth;
      full.classList.add('is-switching');
    }
    const next = viewTransition(view, target, width, { reduced: !animate || reducedMotion?.matches });
    transition = next.duration ? { ...next, target: next.at(1), start: performance.now() } : undefined;
    if (!transition) view = next.at(1);
    schedule();
  }

  function stopMotion() {
    if (!transition) return;
    view = transition.at((performance.now() - transition.start) / transition.duration);
    transition = undefined;
  }

  function regionView(id) {
    const region = REGIONS.find(entry => entry.zone === id);
    const [width, height] = size();
    return fitView(region.zone, regionBounds(region), width, height);
  }

  function playerLatLon() {
    const [lon, lat] = unproject(player.zone, player.e, player.n);
    return [lat, lon];
  }

  function arrival() {
    return arrivalInputs.find(input => input.checked)?.value ?? 'walk';
  }

  function select({ zone: pinZone, e, n, name }) {
    const [lon, lat] = unproject(pinZone, e, n);
    lookup?.abort();
    pin = { zone: pinZone, e, n, lat, lon, name };
    const near = name ? null : nearestLabel(labelSet(), pin, NAME_REACH);
    showCard(name ?? spotTitle(near), Boolean(name || near));
    if (!name && !mock) refineName(pin);
    schedule();
  }

  function showCard(title, named) {
    cardTitle.textContent = title;
    card.classList.toggle('is-unnamed', !named);
    cardMeta.textContent = formatCoordinates(pin.lat, pin.lon);
    const [lat, lon] = playerLatLon();
    const meters = haversine(lat, lon, pin.lat, pin.lon);
    cardDistance.textContent = meters < 30 ? 'You are here' : `${formatDistance(meters)} from you`;
    card.hidden = false;
  }

  // Ask the place index for names close to the pin; the closest one within reach names the spot.
  function refineName(target) {
    const controller = lookup = new AbortController();
    const reach = NAME_REACH;
    const params = new URLSearchParams({
      zone: target.zone, limit: 120,
      bbox: [target.e - reach, target.n - reach, target.e + reach, target.n + reach].map(value => value.toFixed(2)).join(','),
    });
    fetch(`/api/places?${params}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : [])
      .then(records => {
        if (controller.signal.aborted || pin !== target) return;
        const labels = records.filter(place => typeof place.n === 'string' && Number.isFinite(place.x) && Number.isFinite(place.y))
          .map(place => ({ name: place.n, e: place.x, n: place.y, zone: place.z }));
        const near = nearestLabel(labels, target, reach);
        if (near) showCard(spotTitle(near), true);
      })
      .catch(() => {});
  }

  function clearPin() {
    lookup?.abort();
    pin = undefined;
    card.hidden = true;
    schedule();
  }

  function travel() {
    if (!pin) return false;
    arrivalChoice = arrival();
    if (!teleport(pin.lat, pin.lon, arrivalChoice)) return false;
    dialog.close();
    return true;
  }

  function pick(place) {
    const placeZone = place.zone ?? zoneForLonLat(place.lon, place.lat);
    const [e, n] = project(placeZone, place.lon, place.lat);
    moveTo({ zone: placeZone, e, n, scale: PLACE_SCALE[place.kind] ?? 10 });
    select({ zone: placeZone, e, n, name: place.name });
    travelButton.focus({ preventScroll: true });
  }

  function center() {
    const scale = view?.zone === player.zone ? Math.min(view.scale, OPEN_SCALE) : OPEN_SCALE;
    moveTo({ zone: player.zone, e: player.e, n: player.n, scale });
  }

  function requestBounds() {
    if (boundsRequested || mock) return;
    boundsRequested = true;
    fetch('/api/status').then(response => response.ok ? response.json() : null).then(status => {
      if (!status) return;
      tileBounds = new Map(REGIONS.map(region => [region.zone, tileBoundsFor(status, region.zone)]));
      schedule();
    }).catch(() => { boundsRequested = false; });
  }

  function open() {
    view = undefined;
    transition = undefined;
    clearPin();
    for (const input of arrivalInputs) input.checked = input.value === (arrivalChoice ?? (player.mode === 'fly' ? 'fly' : 'walk'));
    dialog.showModal();
    view = { zone: player.zone, e: player.e, n: player.n, scale: OPEN_SCALE };
    requestBounds();
    full.focus({ preventScroll: true });
    schedule();
  }

  for (const [index, region] of REGIONS.entries()) {
    const option = document.createElement('option');
    option.value = region.zone;
    option.textContent = region.label;
    zone.append(option);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'map-region';
    button.dataset.zone = region.zone;
    button.setAttribute('aria-pressed', String(index === 0));
    button.textContent = region.label;
    button.addEventListener('click', () => moveTo(regionView(region.zone)));
    regionBar.append(button);
  }
  zone.addEventListener('change', () => moveTo(regionView(Number(zone.value))));
  const panel = createMapPanel({ mock, onPick: pick });

  const position = event => {
    const rect = full.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };
  function zoomStep(zoomIn, x, y) {
    stopMotion();
    const [width, height] = size();
    moveTo(zoomAbout(view, zoomIn ? ZOOM_STEP : 1 / ZOOM_STEP, x ?? width / 2, y ?? height / 2, width, height));
  }
  const pinOnScreen = (x, y) => {
    if (!pin || pin.zone !== view.zone) return false;
    const [width, height] = size();
    const px = (pin.e - view.e) / view.scale + width / 2, py = (view.n - pin.n) / view.scale + height / 2;
    return Math.hypot(x - px, y - (py - 14)) < PIN_HIT_PX;
  };

  byId('map-center').addEventListener('click', center);
  byId('map-in').addEventListener('click', () => zoomStep(true));
  byId('map-out').addEventListener('click', () => zoomStep(false));
  byId('map-card-close').addEventListener('click', () => { clearPin(); full.focus({ preventScroll: true }); });
  travelButton.addEventListener('click', travel);
  for (const input of arrivalInputs) input.addEventListener('change', () => { arrivalChoice = arrival(); });
  dialog.addEventListener('close', () => {
    drag = undefined;
    transition = undefined;
    lookup?.abort();
    fullPlaces?.close();
    lastFullLabels = [];
    panel.close();
    // Focus would return to the mini-map button, where Space (climb in flight) would open the map again.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    schedule();
  });
  dialog.addEventListener('keydown', event => {
    const target = event.target;
    if (target?.matches?.('input[type="search"]')) return;
    if (event.key === 'Enter' && pin && !target?.matches?.('button, a')) {
      event.preventDefault();
      travel();
    } else if ((event.key === '+' || event.key === '=') && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      zoomStep(true);
    } else if ((event.key === '-' || event.key === '_') && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      zoomStep(false);
    }
  });
  full.addEventListener('wheel', event => {
    event.preventDefault();
    stopMotion();
    const [width, height] = size();
    const notches = Math.max(-3, Math.min(3, event.deltaY / (event.deltaMode === 1 ? 3 : 100))) || Math.sign(event.deltaY);
    view = zoomAbout(view, WHEEL_STEP ** -notches, ...position(event), width, height);
    schedule();
  }, { passive: false });
  full.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    stopMotion();
    const [x, y] = position(event);
    drag = { x, y, e: view.e, n: view.n, id: event.pointerId, moved: false };
    full.setPointerCapture(drag.id);
  });
  full.addEventListener('pointermove', event => {
    const [x, y] = position(event);
    if (drag?.id !== event.pointerId) {
      full.classList.toggle('is-over-pin', pinOnScreen(x, y));
      return;
    }
    drag.moved ||= Math.hypot(x - drag.x, y - drag.y) > 5;
    if (!drag.moved) return;
    full.classList.add('is-dragging');
    view = { ...view, e: drag.e - (x - drag.x) * view.scale, n: drag.n + (y - drag.y) * view.scale };
    schedule();
  });
  full.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    suppressClick = drag.moved;
    drag = undefined;
    full.classList.remove('is-dragging');
  });
  full.addEventListener('lostpointercapture', () => { drag = undefined; full.classList.remove('is-dragging'); });
  // A click chooses a spot; a double click travels when it lands on the pin that was already there, and zooms in
  // about the cursor anywhere else.
  full.addEventListener('click', event => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const [x, y] = position(event);
    if (event.detail >= 2) {
      if (event.detail === 2) {
        if (firstClickOnPin) travel();
        else zoomStep(true, x, y);
      }
      return;
    }
    firstClickOnPin = pinOnScreen(x, y);
    if (firstClickOnPin) return;
    const [width, height] = size();
    const [e, n] = mapPoint(view, width, height, x, y);
    select({ zone: view.zone, e, n });
  });
  full.addEventListener('keydown', event => {
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (pin) travel();
      else select({ zone: view.zone, e: view.e, n: view.n });
    } else if (offsets[event.key]) {
      event.preventDefault();
      stopMotion();
      const [e, n] = offsets[event.key];
      view = { ...view, e: view.e + e * view.scale * 64, n: view.n + n * view.scale * 64 };
      schedule();
    }
  });

  // The mini-map card: a click opens the map (main.js), the wheel steps through its zoom levels.
  miniButton?.addEventListener('wheel', event => {
    event.preventDefault();
    const next = Math.max(0, Math.min(MINI_SCALES.length - 1, miniLevel + Math.sign(event.deltaY)));
    if (next === miniLevel) return;
    miniLevel = next;
    miniButton.dataset.zoom = String(miniLevel);
    schedule();
  }, { passive: false });

  return {
    dialog, open, schedule,
    close() {
      closed = true;
      cancelAnimationFrame(frame);
      lookup?.abort();
      store.close();
      miniPlaces?.close();
      fullPlaces?.close();
    },
  };
}
