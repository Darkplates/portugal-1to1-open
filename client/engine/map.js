import { LC, ROAD, TILE_SIZE } from '../../shared/enums.js';
import { ZONES, project, unproject } from '../../shared/geo.js';
import { loadTile } from './tile-source.js';
import { MapPlaceStore, MapTileStore, mapPoint, mapTileRequests } from './map-data.js';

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

function paintMap(canvas, view, requests, store, places, player, remotePlayers, mini) {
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
  ctx.imageSmoothingEnabled = false;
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
    ctx.lineWidth = cls === ROAD.MOTORWAY ? 2 : 1;
    ctx.stroke();
  }

  const occupied = [];
  ctx.textAlign = 'center';
  ctx.font = mini ? '600 10px system-ui' : '600 12px system-ui';
  for (const place of places) {
    if (place.zone !== view.zone) continue;
    const px = x(place.e), py = y(place.n) - 7;
    if (px < 0 || px > width || py < 10 || py > height) continue;
    const half = ctx.measureText(place.name).width / 2 + 5;
    if (occupied.some(box => Math.abs(py - box.y) < 14 && Math.abs(px - box.x) < half + box.half)) continue;
    occupied.push({ x: px, y: py, half });
    ctx.strokeStyle = '#213235';
    ctx.lineWidth = 3;
    ctx.strokeText(place.name, px, py);
    ctx.fillStyle = '#faf4db';
    ctx.fillText(place.name, px, py);
  }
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
    ctx.rotate(-player.yaw);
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
}

export function createMap({ mock, player, world, places, peers, teleport }) {
  const dialog = document.getElementById('map');
  const mini = document.getElementById('mini-map');
  const full = document.getElementById('full-map');
  const zone = document.getElementById('map-zone');
  const scaleLabel = document.getElementById('map-scale');
  const names = ['Mainland', 'Madeira', 'Western Azores', 'Central Azores', 'Eastern Azores'];
  let view, drag, frame = 0, closed = false;
  const store = new MapTileStore((request, signal) => loadTile({ ...request, mock }, signal), schedule);
  const miniPlaces = mock ? null : new MapPlaceStore(schedule);
  const fullPlaces = mock ? null : new MapPlaceStore(schedule);

  function schedule() {
    if (!closed && !frame) frame = requestAnimationFrame(paint);
  }

  function paint() {
    frame = 0;
    const local = { ...player, scale: 12 };
    const miniRequests = mapTileRequests(local, mini.clientWidth, mini.clientHeight);
    const fullRequests = view && dialog.open ? mapTileRequests(view, full.clientWidth, full.clientHeight) : [];
    store.sync([...miniRequests, ...fullRequests]);
    const labels = [...places(), ...world.mapPlaces()];
    const players = [...peers()];
    const miniLabels = miniPlaces?.sync(local, mini.clientWidth, mini.clientHeight) ?? [];
    paintMap(mini, local, miniRequests, store, [...miniLabels, ...labels], player, players, true);
    if (view && dialog.open) {
      const fullLabels = fullPlaces?.sync(view, full.clientWidth, full.clientHeight) ?? [];
      paintMap(full, view, fullRequests, store, [...fullLabels, ...labels], player, players, false);
      const km = view.scale * 100 / 1000;
      scaleLabel.textContent = km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
    }
  }

  function center() {
    zone.value = player.zone;
    view = { zone: player.zone, e: player.e, n: player.n, scale: 24 };
    schedule();
  }
  function open() {
    center();
    dialog.showModal();
  }
  for (const [id, name] of names.entries()) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = name;
    zone.append(option);
  }
  zone.addEventListener('change', () => {
    const id = Number(zone.value);
    if (id === player.zone) return center();
    const projection = ZONES[id];
    const [e, n] = project(id, projection.lon0, projection.lat0);
    view = { zone: id, e, n, scale: id === 0 ? 320 : 95 };
    schedule();
  });
  const position = event => {
    const rect = full.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };
  function zoom(factor, x = full.clientWidth / 2, y = full.clientHeight / 2) {
    const [e, n] = mapPoint(view, full.clientWidth, full.clientHeight, x, y);
    view.scale = Math.min(320, Math.max(3, view.scale * factor));
    const [nextE, nextN] = mapPoint(view, full.clientWidth, full.clientHeight, x, y);
    view.e += e - nextE;
    view.n += n - nextN;
    schedule();
  }
  document.getElementById('map-center').addEventListener('click', center);
  document.getElementById('map-in').addEventListener('click', () => zoom(0.65));
  document.getElementById('map-out').addEventListener('click', () => zoom(1 / 0.65));
  dialog.addEventListener('close', () => { drag = undefined; fullPlaces?.close(); schedule(); });
  full.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(event.deltaY < 0 ? 0.78 : 1 / 0.78, ...position(event));
  }, { passive: false });
  full.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    const [x, y] = position(event);
    drag = { x, y, e: view.e, n: view.n, id: event.pointerId, moved: false };
    full.setPointerCapture(drag.id);
  });
  full.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const [x, y] = position(event);
    drag.moved ||= Math.hypot(x - drag.x, y - drag.y) > 5;
    if (!drag.moved) return;
    view.e = drag.e - (x - drag.x) * view.scale;
    view.n = drag.n + (y - drag.y) * view.scale;
    schedule();
  });
  full.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) {
      const [e, n] = mapPoint(view, full.clientWidth, full.clientHeight, ...position(event));
      const [lon, lat] = unproject(view.zone, e, n);
      if (teleport(lat, lon)) dialog.close();
    }
    drag = undefined;
  });
  full.addEventListener('lostpointercapture', () => { drag = undefined; });
  full.addEventListener('keydown', event => {
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (event.key === 'Enter') {
      const [lon, lat] = unproject(view.zone, view.e, view.n);
      if (teleport(lat, lon)) dialog.close();
    } else if (offsets[event.key]) {
      const [e, n] = offsets[event.key];
      view.e += e * view.scale * 48;
      view.n += n * view.scale * 48;
      schedule();
    } else return;
    event.preventDefault();
  });
  return {
    dialog, open, schedule,
    close() {
      closed = true;
      cancelAnimationFrame(frame);
      store.close();
      miniPlaces?.close();
      fullPlaces?.close();
    },
  };
}
