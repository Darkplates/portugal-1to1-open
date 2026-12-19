import assert from 'node:assert/strict';
import test from 'node:test';
import { DEG, equatorialVector } from '../../client/sky/astronomy.js';
import { BRIGHT_STARS, createDarkStarPoints, createStarField, GALACTIC_POLE, localCloudGlow,
  STAR_COUNT, starVisibility } from '../../client/sky/night.js';

const field = createStarField();
const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

test('the compact seeded field reaches naked-eye whole-sky magnitude counts', t => {
  assert.equal(field.byteLength, STAR_COUNT * 20);
  assert.ok(STAR_COUNT >= 9000);
  assert.deepEqual(field, createStarField());
  const targets = [[3,170],[4,510],[5,1600],[6,4800],[6.5,9000]];
  const counts = targets.map(() => 0);
  for (let i=0; i<field.length; i+=5) {
    const [x,y,z,magnitude,bv] = field.subarray(i,i+5);
    assert.ok(Math.abs(Math.hypot(x,y,z)-1) < 1e-6);
    assert.ok(Number.isFinite(bv) && magnitude >= -1.47 && magnitude <= 6.5);
    for (const [j,[limit]] of targets.entries()) if (magnitude <= limit) counts[j]++;
  }
  for (const [i,[limit,expected]] of targets.entries()) {
    assert.ok(Math.abs(counts[i]/expected-1) <= 0.30);
    t.diagnostic(`V ≤ ${limit}: ${counts[i]}`);
  }
});

test('named bright anchors match reference J2000 positions and apparent magnitudes', () => {
  // Independent hand reference values, rounded to hundredths of a degree.
  const examples = [
    ['Sirius',101.29,-16.72,-1.46,0.00], ['Arcturus',213.92,19.18,-0.05,1.23],
    ['Vega',279.23,38.78,0.03,0.00], ['Capella',79.17,46.00,0.08,0.80],
    ['Rigel',78.63,-8.20,0.13,-0.03], ['Procyon',114.83,5.22,0.34,0.42],
    ['Betelgeuse',88.79,7.41,0.50,1.85], ['Altair',297.70,8.87,0.77,0.22],
    ['Aldebaran',68.98,16.51,0.85,1.48], ['Antares',247.35,-26.43,1.06,1.84],
    ['Spica',201.30,-11.16,0.98,-0.13], ['Pollux',116.33,28.03,1.14,1.00],
    ['Fomalhaut',344.41,-29.62,1.16,0.09], ['Deneb',310.36,45.28,1.25,0.09],
    ['Regulus',152.09,11.97,1.35,-0.11], ['Menkalinan',89.88,44.95,1.90,0.03],
    ['Polaris',37.95,89.26,1.98,0.60], ['Sadr',305.56,40.26,2.23,0.67],
    ['Alderamin',319.64,62.59,2.45,0.22], ['Aljanah (epsilon Cyg)',311.55,33.97,2.48,1.03],
    ['Fawaris (delta Cyg)',296.24,45.13,2.87,-0.02], ['Nihal',82.06,-20.76,2.84,0.82],
    ['Tabit',72.46,6.96,3.19,0.46], ['Meissa',83.78,9.93,3.39,-0.21],
    ['Errai (gamma Cep)',354.84,77.63,3.21,1.03],
  ];
  for (const [name,ra,dec,m,bv] of examples) {
    const index = BRIGHT_STARS.findIndex(([a,d]) => Math.abs(a-ra)<0.10 && Math.abs(d-dec)<0.10);
    assert.ok(index >= 0, name);
    assert.ok(Math.abs(field[index*5+3]-m) < 0.11, name);
    assert.ok(Math.abs(field[index*5+4]-bv) < 0.20, name);
    assert.ok(dot(field.subarray(index*5,index*5+3),equatorialVector(ra,dec)) > Math.cos(0.10*DEG), name);
  }
});

test('faint star density follows the Milky Way and preserves bright-star clearance', t => {
  const forbidden = BRIGHT_STARS.filter(([, , magnitude]) => magnitude < 4)
    .map(([ra,dec]) => equatorialVector(ra,dec));
  const cap = Math.sin(60*DEG), belt = Math.sin(10*DEG), exclusion = Math.cos(0.30*DEG);
  let inBelt = 0, inCaps = 0;
  for (let i=BRIGHT_STARS.length*5; i<field.length; i+=5) {
    const ray = field.subarray(i,i+3);
    assert.ok(forbidden.every(anchor => dot(ray,anchor) <= exclusion));
    if (field[i+3] < 5) continue;
    const sinLatitude = Math.abs(dot(ray,GALACTIC_POLE));
    if (sinLatitude < belt) inBelt++;
    if (sinLatitude > cap) inCaps++;
  }
  const ratio = (inBelt/belt)/(inCaps/(1-cap));
  assert.ok(ratio >= 2 && ratio <= 3);
  t.diagnostic(`${inBelt} plane stars, ${inCaps} polar stars, density ratio ${ratio.toFixed(3)}`);
});

test('night cloud spill has a continuous 15 km cutoff', () => {
  assert.equal(localCloudGlow([{ distance: 23_000, strength: 1.3 }]), 0);
  assert.equal(localCloudGlow([{ distance: 15_000, strength: 1.3 }]), 0);
  assert.ok(localCloudGlow([{ distance: 14_999, strength: 1.3 }]) < 0.000001);
  assert.equal(localCloudGlow([{ distance: 0, strength: 1.3 }]), 1);
});

test('the dark-site point draw preserves the anchors and drops the faintest catalogue entries', () => {
  const points = createDarkStarPoints();
  assert.ok(points.length < field.length*0.55);
  assert.deepEqual(points.subarray(0, BRIGHT_STARS.length*5), field.subarray(0, BRIGHT_STARS.length*5));
  for (let i=3; i<points.length; i+=5) assert.ok(points[i] <= 5.85);
});

test('the enhanced star field is limited to dark rural observing conditions', () => {
  assert.deepEqual(starVisibility(-0.34,0.29,0.01,-0.4), { rural: 1, urban: 0 });
  assert.deepEqual(starVisibility(-0.45,3.7,0.01,-0.4), { rural: 0, urban: 1 });
  assert.deepEqual(starVisibility(-0.12,0.10,0.01,-0.4), { rural: 0, urban: 0 });
  assert.deepEqual(starVisibility(-0.45,0.10,1,0.64), { rural: 0, urban: 0 });
});
