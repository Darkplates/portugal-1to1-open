import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r80.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 80) fixed-tier High counts from the Round 28 scan
// (test/landmarks-centro/w344-r28-scan.mjs) for the five models
// detailed in this round.
const baseline = [
  {
    "id": "teatro-aveirense",
    "area": 1160.019,
    "density": 9.083,
    "lat": 40.640130336,
    "lon": -8.654124955,
    "rotationDeg": 0,
    "heightM": 17.8,
    "heightRef": "ground",
    "footprint": "fc65078e5b7e7d9c55fbcc29822e88a681cb90110d9fe2281cbcbe2ddd36ba31",
    "tier": [
      {
        "triangles": 10536,
        "draws": 11,
        "digest": "5a1cdfbd30e0360d00b7233d7b1347ee0c1cc0e635c6592aa9fee6e319f1d790"
      },
      {
        "triangles": 5244,
        "draws": 9,
        "digest": "d397c117012ac8aa4ea8ac0fcf2e80a770fe29076ce1b15d336d0b56bd3b58de"
      },
      {
        "triangles": 1542,
        "draws": 6,
        "digest": "f50544c9c474903c5881caca21e64b4b21217cd20dd2c106ab72d8765e6b044b"
      }
    ]
  },
  {
    "id": "termas-de-luso",
    "area": 820.584,
    "density": 11.601,
    "lat": 40.38400011,
    "lon": -8.377044,
    "rotationDeg": -103.83,
    "heightM": 12,
    "heightRef": "ground",
    "footprint": "9725842b975ae696bc567b2bcceb0f1453afe4a6487f998b45f357a709a92188",
    "tier": [
      {
        "triangles": 9520,
        "draws": 11,
        "digest": "69b38c35f920862695050d69e21c0b9f70090fbf15e8e3c99d7b8e1a04e89042"
      },
      {
        "triangles": 6244,
        "draws": 8,
        "digest": "6b2decfeb75b31b87f6c26ab053f744e32a3f3496537e0006724ff19cf5410fa"
      },
      {
        "triangles": 2524,
        "draws": 6,
        "digest": "218a97b4214068cb3a9ffcf87da5c589cc63aae969e016b69371ef37c5aaef4b"
      }
    ]
  },
  {
    "id": "santuario-do-senhor-jesus-da-pedra",
    "area": 791.013,
    "density": 14.178,
    "lat": 39.364581,
    "lon": -9.149966,
    "rotationDeg": 0,
    "heightM": 22,
    "heightRef": "ground",
    "footprint": "bb1af6323d8b858b6648a15519286ad3d533ce8f889ccf2733dfb8a4e3aa3b68",
    "tier": [
      {
        "triangles": 11215,
        "draws": 11,
        "digest": "f77b21421f155035316d57f3db5cce40f6406d7f3721c443df8326a0c91ccdaf"
      },
      {
        "triangles": 8935,
        "draws": 9,
        "digest": "7b82a372cf715f45c1ae32c638d9ccd2ee1674b73342a6e8436b52960ce059ea"
      },
      {
        "triangles": 4411,
        "draws": 6,
        "digest": "3753866e9698e510889e4c47ce3e85edcf79539f75f4d14ef68177d55ecdb8d5"
      }
    ]
  },
  {
    "id": "santuario-do-senhor-jesus-dos-milagres",
    "area": 1173.741,
    "density": 14.433,
    "lat": 39.7903,
    "lon": -8.79474,
    "rotationDeg": 0,
    "heightM": 32,
    "heightRef": "ground",
    "footprint": "b84459ee01fd03f7b1bceeb71d485f202b57e13aa460ba368c184cf4c12ce641",
    "tier": [
      {
        "triangles": 16941,
        "draws": 13,
        "digest": "0668598ac0e05444005bb26064b1da7ae59de788b0952c4d2db10d5ef63bb778"
      },
      {
        "triangles": 11497,
        "draws": 10,
        "digest": "f04939f4b6c3f55ebd4089a561b9d6ff3154df769c79a8e2198fdf0274ea1b6f"
      },
      {
        "triangles": 6431,
        "draws": 7,
        "digest": "4919c77032802b020ca983fe0f39ca97d01337a4f62516adc7ae155d3248d882"
      }
    ]
  },
  {
    "id": "santa-maria-dos-olivais-tomar",
    "area": 861.356,
    "density": 15.601,
    "lat": 39.601500425,
    "lon": -8.407115512,
    "rotationDeg": 0,
    "heightM": 15,
    "heightRef": "ground",
    "footprint": "7b2c2107565fa38b04dca37c2733d4aead69503f77e162a0982ec75bd2922008",
    "tier": [
      {
        "triangles": 13438,
        "draws": 12,
        "digest": "1a748343d2d194518feec9c13984576eb3bf47133289d6ef9b38d9468352d64d"
      },
      {
        "triangles": 8090,
        "draws": 9,
        "digest": "a2aea151f5ed6bdef38fd25a479faf76186670d46d2f19ee5fbaae78482e313f"
      },
      {
        "triangles": 4388,
        "draws": 6,
        "digest": "d2b10102e564233d096818f51176e48d47610e4cdad3ef3f77ed545344ac4d78"
      }
    ]
  }
];
// Binding recorded caps per tier: floor(baseline triangles * 1.25)
// from the existing Ember tests that cover each model (ember-r2 /
// r3 / r4 / r5 / r6). These stack with nothing: the Round 80 counts
// must stay under them and under +25% of the pre-edit counts above.
const caps = {
  "teatro-aveirense": [
    11805,
    5430,
    1792
  ],
  "termas-de-luso": [
    10490,
    6635,
    2795
  ],
  "santuario-do-senhor-jesus-da-pedra": [
    11798,
    9908,
    5153
  ],
  "santuario-do-senhor-jesus-dos-milagres": [
    18581,
    13201,
    7948
  ],
  "santa-maria-dos-olivais-tomar": [
    14547,
    9122,
    5215
  ]
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r80 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r80').sort());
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

test('ember centro s0 r80 keeps surveys, draws and triangle budgets in all tiers', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const first = await scan({ ids });
  assert.deepEqual(first, await scan({ ids }));
  for (const before of baseline) {
    const after = first.find(row => row.id === before.id);
    assert.ok(after, before.id);
    for (const key of surveyFields) assert.equal(after[key], before[key], before.id + ' ' + key);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, before.id);
    assert.ok(after.tier[0].triangles > before.tier[0].triangles, before.id + ' detail increased');
    for (const [i, tier] of after.tier.entries()) {
      assert.equal(tier.draws, before.tier[i].draws, before.id + ' draws at tier ' + i);
      assert.ok(tier.triangles >= before.tier[i].triangles, before.id + ' triangles decreased at tier ' + i);
      assert.ok(tier.triangles <= Math.floor(before.tier[i].triangles * 1.25), before.id + ' triangles at tier ' + i);
      assert.ok(tier.triangles <= caps[before.id][i], before.id + ' recorded cap at tier ' + i);
    }
  }
});
