import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r57.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 57) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 57 edits.
const baseline = [
  {
    "id": "praca-da-fruta",
    "area": 3098.452,
    "lat": 39.40391798,
    "lon": -9.13356639,
    "rotationDeg": -26.79,
    "heightM": 6,
    "heightRef": "ground",
    "footprint": "19937bf1413321ab7d24dd1ebce2eabb8415da7007ba1ee7fa58ad8e6575c917",
    "tier": [
      {
        "triangles": 15168,
        "draws": 7,
        "digest": "e5bb484f47e97434ec9893a260139b92dab0ff7c14e9b2254b406d3faa7f77a1"
      },
      {
        "triangles": 11712,
        "draws": 5,
        "digest": "e85e9a8acb8bd43916023bbc14526bfe35f42b9968b8662274a79d8018ac2f5e"
      },
      {
        "triangles": 10560,
        "draws": 4,
        "digest": "453ec95a6101ca76681b76c9e9a303ab527439ba92e6f741bd965366f0ef3ea6"
      }
    ]
  },
  {
    "id": "mercado-municipal-de-santarem",
    "area": 2434.533,
    "lat": 39.238,
    "lon": -8.686797,
    "rotationDeg": 0,
    "heightM": 11,
    "heightRef": "ground",
    "footprint": "4da75e703041bad82d136f1614bc394710d8420bbc2969d04ce3e27021ff10ee",
    "tier": [
      {
        "triangles": 7428,
        "draws": 14,
        "digest": "c23e687f7853af78a7d98953c394655636077f34667dcbfb64976b1f755e60d7"
      },
      {
        "triangles": 5824,
        "draws": 11,
        "digest": "4409b87b17010246327f35017922192d23f93d597ad2468c1e3e8c047048586e"
      },
      {
        "triangles": 3308,
        "draws": 8,
        "digest": "5a7981f6a0a938d1e85f7311b77bc10c2407bcdb177b6985f34ee2b693d18c2c"
      }
    ]
  },
  {
    "id": "mosteiro-de-santa-maria-de-seica",
    "area": 2987.893,
    "lat": 40.04575,
    "lon": -8.781481,
    "rotationDeg": 0,
    "heightM": 28,
    "heightRef": "ground",
    "footprint": "4ef77977d232af7c11c723f4f6c6f3bb809661bdac2f84edf773c33c241aa5a8",
    "tier": [
      {
        "triangles": 10362,
        "draws": 10,
        "digest": "b89a1b030e80d8b0de227d3c5684edb631179e8826e4de6807f46ea73bc7c0c8"
      },
      {
        "triangles": 6990,
        "draws": 8,
        "digest": "4fb6f78b45e25a00cfc2896abdff36508c02e78326ac44397cf602576dfa2ef0"
      },
      {
        "triangles": 4114,
        "draws": 6,
        "digest": "8a1a5dd29ce7228499250f0ec37c5927095ff509fddd77d7b4996b5ccbbbfef5"
      }
    ]
  },
  {
    "id": "museu-jose-malhoa",
    "area": 1882.111,
    "lat": 39.40085971,
    "lon": -9.13397217,
    "rotationDeg": -178.54,
    "heightM": 11,
    "heightRef": "ground",
    "footprint": "18c60e7df28428c7acf5291ed9573ed3cb80bdcd213dffe133f90bbcd78c261b",
    "tier": [
      {
        "triangles": 9079,
        "draws": 8,
        "digest": "b44a048f853db0328272ae26b927398b30ad0af81d1d284515d18c58a0dbb8bb"
      },
      {
        "triangles": 5719,
        "draws": 6,
        "digest": "714ce53527ba3c10de218103eb6dbfebc4401fb542178f64a80e67093e0f5d46"
      },
      {
        "triangles": 2935,
        "draws": 5,
        "digest": "c1db8a165be73faf62b4446da9be727104a30a0d927283c85ea8833f395bf6bf"
      }
    ]
  },
  {
    "id": "se-de-leiria",
    "area": 3194.974,
    "lat": 39.74618135,
    "lon": -8.8066252,
    "rotationDeg": 73.82,
    "heightM": 24,
    "heightRef": "ground",
    "footprint": "b13c9228dcef725ebae3fc74837bd4aafa513847a46a69c01f4a0a649a83b73a",
    "tier": [
      {
        "triangles": 18417,
        "draws": 11,
        "digest": "cb9ee568f58094e0a21a5cca72cb2d91582afb28cde478613dac795b0570b3f7"
      },
      {
        "triangles": 14085,
        "draws": 8,
        "digest": "017416b7adf35208ce71b08cb165ed4327a7a7c525e3e14fbd738806364e3437"
      },
      {
        "triangles": 7181,
        "draws": 6,
        "digest": "70e22d183b511f1816bc507bac22a859fdfdb05ef601feb4e7159513fa54b245"
      }
    ]
  }
];
// Binding recorded caps: floor(baseline triangles * 1.25) per tier from
// test/landmarks-centro/w344-r30-baseline.json (Praca da Fruta, Mercado
// Municipal de Santarem, Mosteiro de Santa Maria de Seica, Se de
// Leiria) and w344-r31-baseline.json (Museu Jose Malhoa), the same
// superseding budgets used by w344-r30-second.test.js and
// w344-r31.test.js. These stack with nothing: the Round 57 counts must
// stay under them and under +25% of the pre-edit counts above.
const caps = {
  "praca-da-fruta": [
    17760,
    13440,
    12000
  ],
  "mercado-municipal-de-santarem": [
    8565,
    6650,
    3710
  ],
  "mosteiro-de-santa-maria-de-seica": [
    12742,
    8527,
    4992
  ],
  "museu-jose-malhoa": [
    12301,
    7511,
    3801
  ],
  "se-de-leiria": [
    22171,
    16756,
    8216
  ]
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r57 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r57').sort());
  for (const camera of cameras) {
    assert.ok(Number.isFinite(camera.h));
    assert.equal(camera.eye, undefined);
    assert.equal(camera.time, 15);
    assert.equal(camera.date, '2026-06-21');
    const [e, n] = project(0, camera.lon, camera.lat);
    const [te, tn] = project(0, camera.target.lon, camera.target.lat);
    const range = Math.hypot(e - te, n - tn, camera.h - camera.target.h);
    assert.ok(range >= 30 && range <= 60, camera.name + ' range ' + range);
  }
});

test('ember centro s0 r57 keeps surveys, draws and triangle budgets in all tiers', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const first = await scan({ ids });
  assert.deepEqual(first, await scan({ ids }));
  for (const before of baseline) {
    const after = first.find(row => row.id === before.id);
    assert.ok(after, before.id);
    for (const key of surveyFields) assert.equal(after[key], before[key], before.id + ' ' + key);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, before.id);
    for (const [i, tier] of after.tier.entries()) {
      assert.equal(tier.draws, before.tier[i].draws, before.id + ' draws at tier ' + i);
      assert.ok(tier.triangles <= Math.floor(before.tier[i].triangles * 1.25), before.id + ' triangles at tier ' + i);
      assert.ok(tier.triangles <= caps[before.id][i], before.id + ' recorded cap at tier ' + i);
      assert.ok(tier.triangles >= before.tier[i].triangles, before.id + ' triangles decreased at tier ' + i);
    }
  }
});
