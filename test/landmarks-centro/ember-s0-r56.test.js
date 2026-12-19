import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r56.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 56) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 56 edits.
const baseline = [
  {
    "id": "igreja-matriz-de-valega",
    "area": 884.166,
    "lat": 40.83364438,
    "lon": -8.58021311,
    "rotationDeg": 71.02,
    "heightM": 24,
    "heightRef": "ground",
    "footprint": "47f495fb54959d97a446cdbb184dbe4351909e902e79e18acce109a7ce9ba86d",
    "tier": [
      {
        "triangles": 6991,
        "draws": 11,
        "digest": "ccce38d4bb51b089835af06c266b207627de6f2546065085496e285176c8e627"
      },
      {
        "triangles": 5547,
        "draws": 8,
        "digest": "e1ac78077caab07d49163c1d877164f227c3bfdeab460f64c80e31a3f48063ee"
      },
      {
        "triangles": 2797,
        "draws": 6,
        "digest": "ac33976aacd1be38a03df1526ab8de1441be5ffdadefc80cb3bf4f479cb7fe4f"
      }
    ]
  },
  {
    "id": "castelo-de-castelo-novo",
    "area": 1901.079,
    "lat": 40.07796972,
    "lon": -7.49625848,
    "rotationDeg": 3.86,
    "heightM": 13,
    "heightRef": "ground",
    "footprint": "2b2f6e75f7a5926b5b3eb8115613cb310d4db953570ecb34b9e6158d8cc19e56",
    "tier": [
      {
        "triangles": 5332,
        "draws": 10,
        "digest": "72cf12dd53658c4dd52f80219611a391b9c653c2e3a502f64353111ab91ae9e3"
      },
      {
        "triangles": 4828,
        "draws": 8,
        "digest": "f4ed8a6bd0651660710d23f4dccfb2d4e8a423c461f66e1425bd29690b86ecd1"
      },
      {
        "triangles": 3464,
        "draws": 5,
        "digest": "387e305be4db52bb324a8d9f52c4ecf97f590ba9bfd4cfaadc5e8e9ad6ceebd3"
      }
    ]
  },
  {
    "id": "biblioteca-universidade-aveiro",
    "area": 2464.644,
    "lat": 40.631247741,
    "lon": -8.659986817,
    "rotationDeg": 0,
    "heightM": 16.2,
    "heightRef": "ground",
    "footprint": "9916bfc47078c6b440125e8bcf69eaad4c1a57ccdebba10b176193dcad7a3b96",
    "tier": [
      {
        "triangles": 6193,
        "draws": 10,
        "digest": "631594d2aaae138ca0385e389976b48fac06dc08eb87cad4ebffea7d438fda9e"
      },
      {
        "triangles": 5329,
        "draws": 9,
        "digest": "c2e7b92f455334e528b2b01d9453428df20bdc884eb4f03e2a16907f2a1ee4fc"
      },
      {
        "triangles": 3745,
        "draws": 8,
        "digest": "16cbbb38e6cfb88e43ddc498b0eb9dee059e371e568ab9859c1d503fc3b43890"
      }
    ]
  },
  {
    "id": "forte-de-santa-catarina-figueira",
    "area": 869.203,
    "lat": 40.14808722,
    "lon": -8.86628503,
    "rotationDeg": -25.99,
    "heightM": 14,
    "heightRef": "ground",
    "footprint": "b9c6af55128ad29da941cb19e23029072d4d864245b0313cf184604ce3848203",
    "tier": [
      {
        "triangles": 4313,
        "draws": 17,
        "digest": "74032ac3cf30c225b7599d01a069a327007738413ca0f05945da84d1dff54ebe"
      },
      {
        "triangles": 3689,
        "draws": 14,
        "digest": "f8bdfdc356faa3adf1a8ce4db413b9afc4a8633f6ecd0a7de08c0ab4e355702a"
      },
      {
        "triangles": 1869,
        "draws": 9,
        "digest": "a89a019e44d7f9d84cd3742e0ed2a445be3e82c5ff91ca3d03155571ee68caf2"
      }
    ]
  },
  {
    "id": "museu-nacional-de-machado-de-castro",
    "area": 4324.302,
    "lat": 40.20905824,
    "lon": -8.42569118,
    "rotationDeg": -19.02,
    "heightM": 23,
    "heightRef": "ground",
    "footprint": "48b195939780b6978bde009eb6b5f808047103f75cdac0ba2fa43d2eab6b4f56",
    "tier": [
      {
        "triangles": 14819,
        "draws": 11,
        "digest": "0d798e17ab49b8eeabda9b7d4affd829c5141ef92f5812eb2799dabebc3c6b13"
      },
      {
        "triangles": 10667,
        "draws": 9,
        "digest": "9297b2ce55a496f60c17b455c23d7653687f296bd43afc6784cc6eb6ea12689a"
      },
      {
        "triangles": 6849,
        "draws": 6,
        "digest": "e97a727e74008ff82e0ae98e863aa46bd87042d6b594a7d5ef80ddafbc7e4779"
      }
    ]
  }
];
// Binding recorded caps: floor(baseline triangles * 1.25) per tier from
// test/landmarks-centro/w344-r29-baseline.json (Valega, Castelo Novo,
// Biblioteca da Universidade de Aveiro, Forte de Santa Catarina) and
// w344-r28-baseline.json (Machado de Castro), the same superseding
// budgets used by w344-r27-fixes.test.js and the Round 29/28 tests.
// These stack with nothing: the Round 56 counts must stay under them
// and under +25% of the pre-edit counts above.
const caps = {
  "igreja-matriz-de-valega": [
    8463,
    6658,
    3311
  ],
  "castelo-de-castelo-novo": [
    8115,
    6795,
    4410
  ],
  "biblioteca-universidade-aveiro": [
    8456,
    7376,
    4451
  ],
  "forte-de-santa-catarina-figueira": [
    5911,
    4761,
    2146
  ],
  "museu-nacional-de-machado-de-castro": [
    17563,
    12373,
    8126
  ]
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r56 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r56').sort());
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

test('ember centro s0 r56 keeps surveys, draws and triangle budgets in all tiers', {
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
