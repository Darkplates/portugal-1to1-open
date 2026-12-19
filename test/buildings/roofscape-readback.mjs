import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, linkSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, realpathSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, crc32, deflateSync } from 'node:zlib';
import { auditThree } from '../../client/render/program-audit.mjs';
import { applyWindowDepth } from '../../client/render/window-depth.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { ARCH, BF, MAT, ROAD, ROOF, STYLE, TILE_SIZE } from '../../shared/enums.js';
import { building } from './fixture.js';
import { writeFacadeMaps } from './facade-map-fixture.mjs';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { cameraTiles } from '../../client/buildings/tools/modern-audit.mjs';
import { bands } from './r11/reference.mjs';
import { beforePaint } from './r9/reference.mjs';
import { surveyPlaces } from '../../client/buildings/regional-roofscapes.js';
import { granaryCamera } from './regional-roofscape-details.mjs';
import { round21Hooks, round21URL } from './round22-baseline.mjs';
import { babeStairCamera } from './round22-scene.mjs';
import { round22Control, round23Cameras } from './round23-scene.mjs';
import { auditVisibleFacades, facadeIds, instrumentFacade, masterSha, round24Cameras, round24Sources } from './round24-scene.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: local ANGLE DLLs are unavailable');
  process.exit(0);
}
const baseline = process.argv[2] ?? '74e1542';
const utility = process.argv.includes('--utility');
const coast = process.argv.includes("--coast");
const farms = process.argv.includes("--farms");
const large = process.argv.includes("--large");
const metro18 = process.argv.includes('--metro18');
const southern19 = process.argv.includes('--southern19');
const inland20 = process.argv.includes('--inland20');
const regional21 = process.argv.includes('--regional21');
const round22 = process.argv.includes('--round22');
const round22Minho = round22 && process.argv.includes('--minho');
const round23 = process.argv.includes('--round23');
const round25 = process.argv.includes('--round25');
const round26 = process.argv.includes('--round26');
const round27 = process.argv.includes('--round27');
const round28 = process.argv.includes('--round28');
const round29 = process.argv.includes('--round29');
const round30 = process.argv.includes('--round30');
const raking30 = round30 && process.argv.includes('--raking');
const round31 = process.argv.includes('--round31');
const profile31 = round31 && process.argv.includes('--profile');
const patina31 = profile31 && process.argv.includes('--patina-cost');
const round39 = process.argv.includes('--round39');
const historicReview = round39 && process.argv.includes('--historic-review');
const estateReview = round39 && process.argv.includes('--estate-review');
const streetSurfaceReview = round39 && process.argv.includes('--street-surface-review');
const roofPatinaReview = round39 && process.argv.includes('--roof-patina-review');
const roofscapeReview = roofPatinaReview || round39 && process.argv.includes('--roofscape-review');
const roofDeckAudit = roofscapeReview && process.argv.includes('--deck-audit');
const matchedMaterialsReview = streetSurfaceReview || roofscapeReview;
const completeOpeningReview = matchedMaterialsReview || round39 && process.argv.includes('--complete-opening-review');
const qualityTierReview = completeOpeningReview || round39 && process.argv.includes('--quality-tier-review');
const selectedQuality = qualityTierReview && process.argv.includes('--ultra') ? 'ultra' : 'high';
const allWindowReview = qualityTierReview || round39 && process.argv.includes('--all-window-review');
const facadeReview = allWindowReview || round39 && process.argv.includes('--whole-facade-review');
const windowReview = facadeReview || round39 && process.argv.includes('--near-window-review');
const round49 = windowReview || estateReview || historicReview || round39 && process.argv.includes('--bela-vista-rework');
const round48 = round49 || round39 && process.argv.includes('--historic-streets');
const round47 = round48 || round39 && process.argv.includes('--village-roofs');
const round46 = round47 || round39 && process.argv.includes('--regional-homes');
const round45 = round46 || round39 && process.argv.includes('--regional-casings');
const round44 = round45 || round39 && process.argv.includes('--regional-apartments');
const round43 = round44 || round39 && process.argv.includes('--suburban-street');
const round42 = round43 || round39 && process.argv.includes('--suburban-facades');
const roofContrastProof = round39 && process.argv.includes('--roof-contrast');
const liveRoofs = roofscapeReview || round39 && process.argv.includes('--live-roofs');
const roof720 = round39 && process.argv.includes('--720p');
const round38 = round39 || process.argv.includes('--round38');
const profile38 = round38 && process.argv.includes('--profile');
const compact38 = round38 && process.argv.includes('--compact');
const round37 = round38 || process.argv.includes('--round37');
const round36 = round37 || process.argv.includes('--round36');
const surfaceProofDirectory = qualityTierReview ? `${roofPatinaReview ? 'r58' : roofscapeReview ? 'r57' : streetSurfaceReview ? 'r56' : completeOpeningReview ? 'r55' : 'r54'}/${selectedQuality}` : allWindowReview ? 'r53' : facadeReview ? 'r52' : windowReview ? 'r51' : estateReview ? 'r50-estate' : historicReview ? 'r50-historic' : round49 ? 'r49' : round48 ? 'r48' : round47 ? 'r47' : round46 ? 'r46' : round45 ? 'r45' : round44 ? (process.argv.includes('--summer-facades') ? 'r44/frost-control' : 'r44') : round43 ? 'r43' : round42 ? 'r42' : round39 ? roofContrastProof ? 'r41' : liveRoofs && roof720 ? 'r39-review' : 'r39' :
  round38 ? 'r38' : round37 ? 'r37' : 'r36';
const round34 = round36 || process.argv.includes('--round34');
const round33 = round34 || process.argv.includes('--round33');
const round32 = round33 || process.argv.includes('--round32');
const profile32 = round32 && !round36 && process.argv.includes('--profile');
const night32 = round32 && process.argv.includes('--night');
const materialRound = round28 || round29 || round30 || round31 || round32;
const weatherPair = (round27 || materialRound) && process.argv.includes('--weather');
const bothLights30 = (round30 || round31) && weatherPair && process.argv.includes('--both-lights');
const streamed27 = round27 && process.argv.includes('--streamed');
const profile28 = round28 && process.argv.includes('--profile');
const profile29 = round29 && process.argv.includes('--profile');
const profile30 = round30 && process.argv.includes('--profile');
const timingOnly30 = (profile30 || profile31 || profile32 || profile38) && !process.argv.includes('--proof');
const filter30 = profile30 && process.argv.includes('--filter');
const lod30 = profile30 && process.argv.includes('--lod');
const early30 = profile30 && process.argv.includes('--early-sample');
const nocturnal30 = profile30 && process.argv.includes('--night');
const anisotropy30 = filter30 ? Number(process.env.W340_FACADE_ANISO ?? 1) : 0;
const close30 = round30 && process.argv.includes('--close');
const modern30 = round30 && process.argv.includes('--modern-poses');
const region30 = round30 && process.argv.includes('--regional-review');
const mapCost29 = profile29 && process.argv.includes('--map-cost');
const responseCost29 = profile29 && process.argv.includes('--response-cost');
const diagnostic29 = mapCost29 || responseCost29;
const modern29 = round29 && process.argv.includes('--modern-poses');
const surfaceDetail = round26 && process.argv.includes('--detail2');
const surfaceDusk = round26 && process.argv.includes('--dusk');
const occupantsOnly = round26 && process.argv.includes('--occupants-only');
const round24 = process.argv.includes('--round24');
const facadeAudit = round24 || round25;
const auditRound = round25 ? 25 : 24;
const auditDirectory = 'r' + auditRound;
const sameTree = southern19 || inland20 || regional21 || round22 || round23 || facadeAudit || round26 || round27 || materialRound;
const southernProfile = southern19 && process.argv.includes('--profile');
const inlandProfile = inland20 && process.argv.includes('--profile');
const regionalProfile = regional21 && process.argv.includes('--profile');
const round22Profile = round22 && process.argv.includes('--profile');
const round23Profile = round23 && process.argv.includes('--profile');
const pairedTownProfile = southernProfile || inlandProfile || regionalProfile || round22Profile || round23Profile;
const round21Snapshot = process.env.W340_ROUND21;
const round22Snapshot = process.env.W340_ROUND22;
const round23Snapshot = process.env.W340_ROUND23;
const auditSnapshot = round25 ? process.env.W340_ROUND24 : round23Snapshot;
const round25Snapshot = process.env.W340_ROUND25;
const round26Snapshot = process.env.W340_ROUND26;
const round27Snapshot = process.env.W340_ROUND27;
const round28Snapshot = process.env.W340_ROUND28;
const round29Snapshot=process.env.W340_ROUND29;
const round30Snapshot=process.env.W340_ROUND30;
const round31Snapshot=process.env.W340_ROUND31;
const round32Snapshot=process.env.W340_ROUND32;
const round33Snapshot=process.env.W340_ROUND33;
const profileVariant30 = filter30 || lod30 || early30;

if (!hasReplayControls(
  ...(round22 ? ['W340_ROUND21'] : []),
  ...(round23 ? ['W340_ROUND22'] : []),
  ...(facadeAudit ? [`W340_ROUND${auditRound - 1}`] : []),
  ...(round26 ? ['W340_ROUND25'] : []),
  ...(round27 ? ['W340_ROUND26'] : []),
  ...(round28 || profile29 || profile30 || profile31 || profile32 ? ['W340_ROUND27'] : []),
  ...(round28 || round29 ? ['W340_ROUND28'] : []),
  ...(round34 && !round36 ? ['W340_ROUND33'] : []),
  ...(round33 && !round34 ? ['W340_ROUND32'] : []),
  ...(round32 && !round33 ? ['W340_ROUND31'] : []),
  ...(round31 ? ['W340_ROUND30'] : []),
  ...(round30 && !profileVariant30 ? ['W340_ROUND29'] : []),
)) process.exit(0);
const metro17 = metro18 || process.argv.includes('--metro17');
const metro = metro17 || process.argv.includes('--metro');
const village = sameTree || metro || process.argv.includes('--village');
const islands = village || process.argv.includes("--islands");
const flight = islands || large || farms || coast || process.argv.includes("--flight");
const districts = flight || process.argv.includes('--districts');
const towns = districts || process.argv.includes('--towns');
const belts = towns || process.argv.includes('--belts');
const followup = belts && process.argv.includes('--followup');
const north = belts || process.argv.includes('--north');
const regional = north || process.argv.includes('--regional');
const fronts = regional || process.argv.includes('--fronts');
const houses = fronts || process.argv.includes('--houses');
const polish = houses || process.argv.includes('--polish');
const blocks = polish && process.argv.includes('--blocks');
const modern = polish || utility || process.argv.includes('--modern');
const parity = modern || process.argv.includes('--parity');
const root = new URL('../../', import.meta.url);
const buildURL = new URL('client/buildings/build.js', root).href;
const materialsURL = new URL('client/buildings/materials.js', root).href;
const kinds = ['bld.roof.flat', 'bld.facade', 'bld.glass', 'bld.roof.tile', 'bld.detail'];
const names = ['flat', 'facade', 'glass', 'roof', 'block'];
const surfaces = [64, 32, 48, 128, 192];
if (round38) {
  kinds.push('bld.facade.far','bld.roof.tile.far');
  names.push('compact','compactroof');
  surfaces.push(33,129);
}
if (towns) {
  kinds.push('scene');
  names.push('scene');
  surfaces.push(96);
}
const noTrim = 'if (historic) box(mesh, x + uy * .055';
const cameraWidth = modern && !blocks && !roof720 ? 2560 : 1280;
const cameraHeight = modern && !blocks && !roof720 ? 1440 : 720;

function tileInReviewFrustum(request, e, n, pose) {
  const size = TILE_SIZE[request.level];
  const rightScale = Math.tan(67 * Math.PI / 360) * cameraWidth / cameraHeight;
  const sy = Math.sin(pose.yaw), cy = Math.cos(pose.yaw);
  const sp = Math.sin(pose.pitch), cp = Math.cos(pose.pitch);
  let planes = 0;
  // Allow for owner footprints crossing the cell and for pitched views.
  for (const x of [request.x*size-e-96, (request.x+1)*size-e+96])
    for (const z of [n-(request.y+1)*size-96,n-request.y*size+96])
      for (const height of [-420,420]) {
        const depth = -(sy*x+cy*z)*cp + height*sp;
        const right = cy*x-sy*z;
        if (depth>=.1) planes |= 1;
        if (right>=-depth*rightScale) planes |= 2;
        if (right<=depth*rightScale) planes |= 4;
      }
  return planes === 7;
}

function liveRoofTiles(zone,e,n,pose) {
  const tiles = [];
  const requests = tileLeaves(selectTiles(zone,e,n,selectedQuality));
  const wideReview = completeOpeningReview && !process.argv.includes('--local-review');
  const visible = wideReview ? requests.filter(request => request.level<=1 &&
    (request.level===0 || request.distance<=TILE_SIZE[1]) && tileInReviewFrustum(request,e,n,pose)) : undefined;
  const visibleKeys = new Set(visible?.map(request => request.key));
  const neighbours = new Set(visible?.flatMap(({zone,level,x,y}) => [-1,0,1].flatMap(dx =>
    [-1,0,1].map(dy => [zone,level,x+dx,y+dy].join('/')))));
  for (const request of requests) {
    if (wideReview ? !neighbours.has(request.key) : request.distance>450 || request.level>1) continue;
    const file = new URL(`data/tiles-v10/${request.zone}/${request.level}/${request.x}/${request.y}.bin.gz`,root);
    if (existsSync(file)) tiles.push({...decodeTile(gunzipSync(readFileSync(file))),request,
      proofNeighbour:wideReview && !visibleKeys.has(request.key)});
  }
  return tiles;
}

async function workerRoofBuffers(tile,tiles,build,anchorE,anchorN,fittings,tag) {
  const landmarkIds=(tile.buildings ?? []).map(b=>b.landmark).filter(Boolean);
  const result=await buildTilePayload({...tile.request,quality:selectedQuality,facadeEye:[anchorE,anchorN],
    neighbours:tiles.filter(t=>t!==tile && t.level===tile.level && Math.abs(t.x-tile.x)<=1 && Math.abs(t.y-tile.y)<=1),
    landmarkIds,pluginIds:['landscape']},tile,{
    ground:{buildTerrain:()=>[]},
    styleRuralBuildings,
    buildings:{buildBuildings(input,opts) {
      tile.residentDetail=opts.detail;
      return build(input,{...opts,detail:round42 && compact38 ? 0 : opts.detail,
        residentRoofscape:round42 || tag==='candidate',
        onResidentRoof:tag==='candidate' ? (b,plan,range)=>fittings.push({id:b.id,plan,range}) : undefined});
    }},
  });
  return result.meshes.filter(mesh=>kinds.includes(mesh.key));
}
const scan = JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-national.json', root)));
const street = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave25-street.json', root)));
const poses = [scan.find(p => p.name === 'baixa-noon'), street.find(p => p.name === 'lisboa-rua-augusta'),
  { name: 'close-eave', h: 1.7, yaw: 0, pitch: .63, detail: 2 }];
const withoutInlandShader = source => source
  .replace('${inlandTownGLSL.kind}', 'const int inland = 0;')
  .replace(/\$\{inlandTownGLSL\.\w+\}/g,'');

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three' ? { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true } : next(specifier, context);
  },
  load(url, context, next) {
    const tag = new URL(url).search.slice(1);
    if (!tag) return next(url, context);
    const sourcePath = basename(new URL(url).pathname);
    if (southernProfile && sourcePath === 'materials.js' && tag === 'baseline') {
      const source = readFileSync(new URL('client/buildings/materials.js',root),'utf8')
        .replace(/\$\{southernTownGLSL\.\w+\}/g,'');
      return {format:'module',source,shortCircuit:true};
    }
    if (inlandProfile && sourcePath === 'materials.js' && tag === 'baseline') {
      const source = withoutInlandShader(readFileSync(new URL('client/buildings/materials.js',root),'utf8'));
      return {format:'module',source,shortCircuit:true};
    }
    if (regionalProfile && sourcePath === 'materials.js' && tag === 'baseline') {
      const source = readFileSync(new URL('client/buildings/materials.js',root),'utf8')
        .replace('${roofscapeGLSL.flags}', 'const bool northWall = false, beltWall = false, beltRecent = false;')
        .replace(/\$\{roofscapeGLSL\.\w+\}/g,'');
      return {format:'module',source,shortCircuit:true};
    }
    // Compare against the same tree with the house pass and its GLSL removed.
    if (flight) return next(url,context);
    if (houses) {
      let current = withoutInlandShader(readFileSync(new URL('client/buildings/'+sourcePath,root),'utf8'))
        .replace(/\$\{districtGLSL\.\w+\}/g,'');
      if (districts) return {format:'module',source:current.replace('${beltGLSL.paint}',beforePaint),shortCircuit:true};
      current=current.replace(/\$\{craftGLSL\.\w+\}/g,'');
      if (towns) return {format:'module',source:current,shortCircuit:true};
      if (belts) return {format:'module',source:current.replace(/\$\{beltGLSL\.\w+\}/g,''),shortCircuit:true};
      if (north) return {format:'module',source:current.replace(/\$\{northGLSL\.\w+\}/g,''),shortCircuit:true};
      if (regional) return {format:'module',source:current.replace(/\$\{regionalGLSL\.\w+\}/g,''),shortCircuit:true};
      if (fronts) return {format:'module',source:current.replace(/\$\{periodGLSL\.\w+\}/g,''),shortCircuit:true};
      const source = current.replace('${houseGLSL}', '').replace('${houseOpeningGLSL}', '')
        .replace(/  if \(vBldSurface.x >= 208\.0\) paint = bldHousePaint[^;]+;\s+else if/, '  if');
      return {format:'module',source,shortCircuit:true};
    }
    let source = execFileSync('git', ['show', `${baseline}:client/buildings/${sourcePath}`], { cwd: root, encoding: 'utf8' });
    if (polish) source = source.replace("'./modern-blocks.js'", "'./modern-blocks.js?baseline'");
    if (tag === 'no-boxes') source = source.replace(noTrim, 'if (false) box(mesh, x + uy * .055')
      .replace('if (courses && pitch?.heightAt', 'if (false && pitch?.heightAt');
    if (tag === 'no-cap') source = source.replace('[...inner[i], roof]], trim);', '[...inner[i], roof]], roofColor);');
    if (tag === 'no-shader-cornice') source = source.replace('float cornice = bldLine(v - roofline + 0.21, islandTown || minhoTown ? 0.18 : 0.13, footprint.y)',
      'float cornice = 0.0').replace('float cap = bldLine(v - roofline + 0.12, 0.075, footprint.y);', 'float cap = 0.0;')
      .replace('float cap = bldLine(v - roofline + 0.18, 0.145, footprint.y);', 'float cap = 0.0;');
    return { format: 'module', source, shortCircuit: true };
  },
});
const builds = {}, shaders = {};
const round21 = round22 && round21Hooks(round21Snapshot);
const round23Control = round23 && round22Control(round22Snapshot);
const round24Control = facadeAudit && round24Sources(auditSnapshot, auditRound - 1);
const round25Control = round26 && round24Sources(round25Snapshot,25);
const round26Control = round27 && round24Sources(round26Snapshot,26);
const round27Control = (round28 || profile29 || profile30 || profile31 || profile32) && round24Sources(round27Snapshot,27);
const round28Control = (round28 || round29) && round24Sources(round28Snapshot,28);
const round29Control = round30 && !profileVariant30 && round24Sources(round29Snapshot,29);
const round30Control = round31 && round24Sources(round30Snapshot,30);
const round31Control = round32 && !round33 && round24Sources(round31Snapshot,31);
const round38Revision = round39 && execFileSync('git',['log','-1','--format=%H','--grep=buildings: W340 round 38'],
  {cwd:root,encoding:'utf8'}).trim();
const round38Snapshot = process.env.W340_ROUND38?.trim();
const round38ArchiveBytes = round39 && !round42 && !round38Revision && !round38Snapshot
  ? readFileSync(new URL('./r39/round38-source.json.gz',import.meta.url)) : null;
if (round38ArchiveBytes) assert.equal(createHash('sha256').update(round38ArchiveBytes).digest('hex'),
  'a823e05d7d1c9eb952b355987dbc0c7c4c084186ba5613c914ab32885b20e9b6','Approved Round 38 source archive');
const round38Archive = round38ArchiveBytes ? JSON.parse(gunzipSync(round38ArchiveBytes)) : null;
const archivedRound38 = file => Object.hasOwn(round38Archive,file) ? round38Archive[file] :
  execFileSync('git',['show',`e76fe12c8fb36aef3cc7e7574d66a5eb5c91fe49:client/buildings/${file}`],{cwd:root,encoding:'utf8'});
const round57Bytes = roofPatinaReview ? readFileSync(new URL('./r58/round57-source.json.gz',import.meta.url)) : null;
if (round57Bytes) assert.equal(createHash('sha256').update(round57Bytes).digest('hex'),
  '31d170e076a057615419e5a0c700f7e3fcfe6b551725dcdb4ce73b9f5bce8056','Round 57 source archive');
const round57Archive = round57Bytes ? JSON.parse(gunzipSync(round57Bytes)) : null;
const round56Bytes = roofscapeReview && !roofPatinaReview ? readFileSync(new URL('./r57/round56-source.json.gz',import.meta.url)) : null;
if (round56Bytes) assert.equal(createHash('sha256').update(round56Bytes).digest('hex'),
  '2a8bece064a513ec4f1b5fee44781fe05649c0b2dc58bd93465008f00f620e46');
const round56Archive = round56Bytes ? JSON.parse(gunzipSync(round56Bytes)) : null;
const round55Bytes = streetSurfaceReview ? readFileSync(new URL('./r56/round55-source.json.gz',import.meta.url)) : null;
if (round55Bytes) assert.equal(createHash('sha256').update(round55Bytes).digest('hex'),
  '3172667df8f3970500df148478b2116acb2053f687ce406756f3cbc9185b7872','Round 55 source archive');
const round55Archive = round55Bytes ? JSON.parse(gunzipSync(round55Bytes)) : null;
const round54Bytes = completeOpeningReview && !matchedMaterialsReview ? readFileSync(new URL('./r55/round54-source.json.gz',import.meta.url)) : null;
if (round54Bytes) assert.equal(createHash('sha256').update(round54Bytes).digest('hex'),
  'cd4c4d022846712bef42c16430a9d81d4e92c18878346cce95a0ff0808fd3007','Round 54 source archive');
const round54Archive = round54Bytes ? JSON.parse(gunzipSync(round54Bytes)) : null;
const round53Bytes = qualityTierReview && !completeOpeningReview ?
  readFileSync(new URL('./r54/round53-source.json.gz',import.meta.url)) : null;
if (round53Bytes) assert.equal(createHash('sha256').update(round53Bytes).digest('hex'),
  '088a82560ac0a2a309a3b33c06c5ffcbaab4f2b319477437fe5d94807ac823b7','Round 53 source archive');
const round53Archive = round53Bytes ? JSON.parse(gunzipSync(round53Bytes)) : null;
const round52Bytes = allWindowReview && !qualityTierReview ? readFileSync(new URL('./r53/round52-source.json.gz',import.meta.url)) : null;
if (round52Bytes) assert.equal(createHash('sha256').update(round52Bytes).digest('hex'),
  '8ee8538188a4a0dec02620fdd53358c73319384281b6febf7fe1b09ea08e38a4','Round 52 source archive');
const round52Archive = round52Bytes ? JSON.parse(gunzipSync(round52Bytes)) : null;
const round51Bytes = facadeReview && !allWindowReview ? readFileSync(new URL('./r52/round51-source.json.gz',import.meta.url)) : null;
if (round51Bytes) assert.equal(createHash('sha256').update(round51Bytes).digest('hex'),
  '26f2cf0839dc14171aca7894c0c32fe988c23fa16a6ec077521417afc95aa925','Round 51 source archive');
const round51Archive = round51Bytes ? JSON.parse(gunzipSync(round51Bytes)) : null;
const round50Bytes = windowReview && !facadeReview ? readFileSync(new URL('./r51/round50-source.json.gz',import.meta.url)) : null;
if (round50Bytes) assert.equal(createHash('sha256').update(round50Bytes).digest('hex'),
  'a6022c1cb0acdfbdac6ddc052f9a58ea684b80e6333b26b40db8ae064d6112ca','Round 50 source archive');
const round50Archive = round50Bytes ? JSON.parse(gunzipSync(round50Bytes)) : null;
const round48Bytes = round49 && !windowReview ? readFileSync(new URL('./r49/round48-source.json.gz',import.meta.url)) : null;
if (round48Bytes) assert.equal(createHash('sha256').update(round48Bytes).digest('hex'),
  '1126dd68cb2566a0e7d799c788ce165309dd1d2d9c69d4093744c2a406470eda','Round 48 source archive');
const round48Archive = round48Bytes ? JSON.parse(gunzipSync(round48Bytes)) : null;
const round47Bytes = round48 && !round49 ? readFileSync(new URL('./r48/round47-source.json.gz',import.meta.url)) : null;
if (round47Bytes) assert.equal(createHash('sha256').update(round47Bytes).digest('hex'),
  'aed67c0a839298c5ebbf0df13f2bc6f54e20a926762f9157e1383f5de04e25f8','Round 47 source archive');
const round47Archive = round47Bytes ? JSON.parse(gunzipSync(round47Bytes)) : null;
const round46Bytes = round47 && !round48 ? readFileSync(new URL('./r47/round46-source.json.gz',import.meta.url)) : null;
if (round46Bytes) assert.equal(createHash('sha256').update(round46Bytes).digest('hex'),
  '0f1bbf63a8bf8e04c724b79d8e5f3f76014bef10a5cadecbc8efec6b41760a8d','Round 46 source archive');
const round46Archive = round46Bytes ? JSON.parse(gunzipSync(round46Bytes)) : null;
const round45Bytes = round46 && !round47 ? readFileSync(new URL('./r46/round45-source.json.gz',import.meta.url)) : null;
if (round45Bytes) assert.equal(createHash('sha256').update(round45Bytes).digest('hex'),
  '6f57cbcc7b4354e30aca6cd32ff3161668643cfbffc6b5688a698ee2c0edfb71','Round 45 source archive');
const round45Archive = round45Bytes ? JSON.parse(gunzipSync(round45Bytes)) : null;
const round44Bytes = round45 && !round46 ? readFileSync(new URL('./r45/round44-source.json.gz',import.meta.url)) : null;
if (round44Bytes) assert.equal(createHash('sha256').update(round44Bytes).digest('hex'),
  'cb3a08e134d1304cb044da8061af7c64b6122430c6ad497a79eb51b09bf82171','Round 44 source archive');
const round44Archive = round44Bytes ? JSON.parse(gunzipSync(round44Bytes)) : null;
const round43Bytes = round44 && !round45 ? readFileSync(new URL('./r44/round43-source.json.gz',import.meta.url)) : null;
if (round43Bytes) assert.equal(createHash('sha256').update(round43Bytes).digest('hex'),
  '2bd966f3ef91d694ee4434f728e86c5a1d8be7bd7fbcb8933691294abdc94685','Round 43 source archive');
const round43Archive = round43Bytes ? JSON.parse(gunzipSync(round43Bytes)) : null;
const round42Bytes = round43 && !round44 ? readFileSync(new URL('./r43/round42-source.json.gz',import.meta.url)) : null;
if (round42Bytes) assert.equal(createHash('sha256').update(round42Bytes).digest('hex'),
  '6f2bb41c3f0d2bf11eee54c016a5ec90df050e8bae456abf5556115b229cfcef','Round 42 source archive');
const round42Archive = round42Bytes ? JSON.parse(gunzipSync(round42Bytes)) : null;
const round41Bytes = round42 && !round43 ? readFileSync(new URL('./r42/round41-source.json.gz',import.meta.url)) : null;
if (round41Bytes) assert.equal(createHash('sha256').update(round41Bytes).digest('hex'),
  'd00a1e425523407046558db518a166854a2630eef1f2633086d57855eb1418fc','Round 41 source archive');
const round41Archive = round41Bytes ? JSON.parse(gunzipSync(round41Bytes)) : null;
const sampleControl = round42 ? round24Sources(file => (round57Archive ?? round56Archive ?? round55Archive ?? round54Archive ?? round53Archive ?? round52Archive ?? round51Archive ?? round50Archive ?? round48Archive ?? round47Archive ?? round46Archive ?? round45Archive ?? round44Archive ?? round43Archive ?? round42Archive ?? round41Archive)[file] ??
  execFileSync('git',['show',`a16eb0d:client/buildings/${file}`],{cwd:root,encoding:'utf8'}),roofPatinaReview ? 57 : roofscapeReview ? 56 : streetSurfaceReview ? 55 : completeOpeningReview ? 54 : qualityTierReview ? 53 : allWindowReview ? 52 : facadeReview ? 51 : windowReview ? 50 : round49 ? 48 : round48 ? 47 : round47 ? 46 : round46 ? 45 : round45 ? 44 : round44 ? 43 : round43 ? 42 : 41) :
  round39 ? round24Sources(round38Archive ? archivedRound38 : round38Snapshot,38,
  round38Revision || 'HEAD') : round38 ? round24Sources(undefined,37,'e76fe12c8fb36aef3cc7e7574d66a5eb5c91fe49') : round36 && (round37
  ? round24Sources(undefined,36,'5d58cdb393abcb4b4fb1328a67085e9f22f0326f')
  : round24Sources(undefined,35,'2b3c4fd9ffda7c402a5e9838d26d702b41b97467'));
const round32Control = round33 && !round36 && (round34 ? round24Sources(round33Snapshot,33) : round24Sources(round32Snapshot,32));
try {
  if (facadeAudit) {
    builds.master = (await import(round24Control.master('build.js'))).buildBuildings;
    shaders.master = (await import(round24Control.master('materials.js'))).createBuildingMaterials;
  }
  const saved = (tag,file) => {
    if (round42 && tag==='baseline') return sampleControl.previous(file);
    if (round36 && tag==='baseline') return (round39 && !round38Revision ? sampleControl.previous : sampleControl.master)(file);
    if (tag==='baseline') {
      if (round28 || profile29 || profile30 || profile31 || profile32) return round27Control.previous(file);
      if (round29) return round28Control.previous(file);
      if (round30) return round29Control.previous(file);
      if (round31) return round30Control.previous(file);
      if (round32) return (round33 ? round32Control : round31Control).previous(file);
    }
    if (profile32 && tag==='middle') return (round33 ? round32Control : round31Control).previous(file);
    if (profile31 && tag==='middle') return round30Control.previous(file);
    if (profile30 && tag==='middle' && !profileVariant30) return round29Control.previous(file);
    if (profile29 && tag==='middle' || round28 && tag==='candidate') return round28Control.previous(file);
  };
  for (const tag of ['baseline', 'no-boxes', 'no-cap', 'candidate', ...(profile29 || profile30 || profile31 || profile32 ? ['middle'] : [])]) {
    const url = saved(tag,'build.js') ?? (
      round27 && tag === 'baseline' ? round26Control.previous('build.js') :
      round26 && tag === 'baseline' ? round25Control.previous('build.js') :
      facadeAudit && tag === 'baseline' ? round24Control.previous('build.js') :
      round23 && tag === 'baseline' ? round23Control.buildURL :
      round22 && tag === 'baseline' ? round21URL('build.js') : tag === 'candidate' ? buildURL : buildURL+'?'+tag);
    builds[tag] = (await import(url)).buildBuildings;
  }
  for (const tag of ['baseline', 'no-shader-cornice', 'candidate', ...(profile29 || profile30 || profile31 || profile32 ? ['middle'] : [])]) {
    const url = diagnostic29 && tag==='middle' ? materialsURL : saved(tag,'materials.js') ?? (
      round27 && tag === 'baseline' ? round26Control.previous('materials.js') :
      round26 && tag === 'baseline' ? round25Control.previous('materials.js') :
      facadeAudit && tag === 'baseline' ? round24Control.previous('materials.js') :
      round23 && tag === 'baseline' ? round23Control.materialsURL :
      round22 && tag === 'baseline' ? round21URL('materials.js') : tag === 'candidate' ? materialsURL : materialsURL+'?'+tag);
    shaders[tag] = (await import(url)).createBuildingMaterials;
  }
} finally {
  round21?.deregister?.();
  round23Control?.deregister?.();
  round24Control?.deregister?.();
  round25Control?.deregister?.();
  round26Control?.deregister?.();
  round27Control?.deregister?.();
  round28Control?.deregister?.();
  round29Control?.deregister?.();
  round30Control?.deregister?.();
  round31Control?.deregister?.();
  round32Control?.deregister?.();
  sampleControl?.deregister?.();
  hooks.deregister();
}

class Color extends auditThree.Color {
  constructor(rgb) {
    super(rgb);
    [this.r, this.g, this.b] = [16, 8, 0].map(shift => {
      const channel = ((rgb >> shift) & 255) / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
  }
}

const vert = `in vec4 clip;
in vec3 linearColor, viewPosition, inputNormal;
in vec2 uv;
out vec3 vPaint, vViewPosition, vNormal;
void main() {
  vec3 transformed = vec3(uv.x, 0.0, uv.y);
  #include <begin_vertex>
  vPaint = linearColor;
  vViewPosition = viewPosition;
  vNormal = inputNormal;
  gl_Position = clip;
  #include <project_vertex>
}`;
const frag = `in vec3 vPaint, vViewPosition, vNormal;
out vec4 colour;
uniform float uNight;
uniform float uBldHour;
vec3 toSRGB(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
void main() {
  vec4 diffuseColor = vec4(vPaint, 1.0);
  vec3 totalEmissiveRadiance = vec3(0.0);
  float roughnessFactor = 0.89;
  vec3 normal = normalize(vNormal);
  #include <color_fragment>
  #include <normal_fragment_maps>
  #include <roughnessmap_fragment>
  #include <emissivemap_fragment>
  float light = 0.38 + 0.58 * max(0.0, dot(normal, vec3(-0.25, 0.9, 0.35)));
  colour = vec4(toSRGB(clamp(diffuseColor.rgb * light, 0.0, 1.0)), surfaceID);
}`;
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const strip = glsl => glsl.replace(/^\s*#include <[^>]+>\s*$/gm, '');

function prepareShaders(directory, compile, audit = false, diagnostic, anisotropy) {
  const mappedFacade = materialRound || matchedMaterialsReview;
  const materials = compile({ THREE: { ...auditThree, Color },
    settings:{buildingMaterialMaps:mappedFacade, ...(matchedMaterialsReview && {quality:selectedQuality})},
    ...(matchedMaterialsReview && {renderer:{capabilities:{getMaxAnisotropy:()=>16}}}) });
  const layouts = kinds.map((key, index) => {
    if (key==='scene') {
      writeFileSync(join(directory,'scene.vert'),prefix+
        'in vec4 clip; in vec3 linearColor; out vec3 shade; void main(){gl_Position=clip; shade=linearColor;}');
      writeFileSync(join(directory,'scene.frag'),prefix+
        'in vec3 shade; out vec4 colour; void main(){colour=vec4(sqrt(shade*.79),96./255.);}');
      return ['4clip','3linearColor','3viewPosition','3inputNormal','2uv'];
    }
    const vertexShader = key === 'bld.facade' || key === 'bld.glass'
      ? vert.replace('linearColor, viewPosition, inputNormal', 'inputNormal')
        .replace('vPaint = linearColor;', 'vPaint = vec3(1.0);')
        .replace('vViewPosition = viewPosition;', mappedFacade ? `
          float right=clip.x*${(Math.tan(67*Math.PI/360)*cameraWidth/cameraHeight).toFixed(12)};
          float up=clip.y*${Math.tan(67*Math.PI/360).toFixed(12)};
          float side=uCaptureAngles.z*up-uCaptureAngles.w*clip.w;
          vViewPosition=-vec3(uCaptureAngles.y*right+uCaptureAngles.x*side,
            uCaptureAngles.w*up+uCaptureAngles.z*clip.w, -uCaptureAngles.x*right+uCaptureAngles.y*side);
        ` : 'vViewPosition = vec3(0.0);') :
      roofscapeReview && key === 'bld.roof.tile.far'
        ? 'attribute float aCaptureElevation;\n' + vert.replace('vec3(uv.x, 0.0, uv.y)', 'vec3(uv.x, aCaptureElevation, uv.y)')
        : vert;
    const cameraUniform=mappedFacade ? 'uniform vec4 uCaptureAngles;\n' : '';
    const shader = { vertexShader: cameraUniform+(round43 ? '#define BLD_CAPTURE_NORMAL\n' : '')+
      'const mat4 modelViewMatrix = mat4(1.0);\n'+vertexShader,
      fragmentShader:frag,uniforms:{} };
    materials[key].onBeforeCompile?.(shader);
    if (windowReview && key==='bld.facade') assert.ok(applyWindowDepth(shader),'Render window-depth attachment');
    if (audit && key === 'bld.facade') instrumentFacade(shader);
    if (coast && compile===shaders.baseline) shader.fragmentShader=shader.fragmentShader
      .replace(/  bool barraHouse[\s\S]*?  float stackSize/,bands[0]+'  float stackSize')
      .replace('  if (limeTown) stone=trim;\n',bands[1])
      .replace('  if ((cutStone || ochreTown) && !arcade)',bands[2]+'  if ((cutStone || ochreTown) && !arcade)')
      .replace('if (!barraHouse) paint = mix(paint,stone,head','paint = mix(paint,stone,head')
      .replace('vec2(.084,.093)','vec2(.238,.242)');
    let fragment = shader.fragmentShader.replaceAll('uniform float uBldHour;', '')
      .replaceAll('uniform float uNight;', '').replace('uniform float uBldRoofNight;', '')
      .replaceAll('uBldRoofNight', 'uNight');
    if (diagnostic==='map' && key==='bld.facade') {
      assert.ok(fragment.includes('if (bldMapCoverage > .008)'));
      fragment=fragment.replace('if (bldMapCoverage > .008)','if (false)');
    }
    if (diagnostic==='response' && key==='bld.facade') {
      const normal='normal = bldMapNormal(normal,viewMatrix[1].xyz);';
      const rough='roughnessFactor = clamp(roughnessFactor+bldWallResponse.z,.35,1.0);';
      assert.ok(fragment.includes(normal) && fragment.includes(rough));
      fragment=fragment.replace(normal,'').replace(rough,'');
    }
    if (diagnostic==='lod' && key==='bld.facade') {
      const sample=/textureGrad\(uBldMaterialMap,vec3\(p,float\(layer\)\),\s*directional \? dx : vec2\(footprint,0.0\),directional \? dy : vec2\(0.0,footprint\)\)/;
      assert.match(fragment,sample);
      fragment=fragment.replace(sample,'textureLod(uBldMaterialMap,vec3(p,float(layer)),log2(max(1.,256.*footprint)))');
    }
    if (diagnostic==='early-sample' && key==='bld.facade') {
      const sample='vec4 surface = bldMapTexture(layer,seed,uvDx,uvDy);';
      const ready='bldMapGradients = vec4(uvDx,uvDy);';
      assert.ok(fragment.includes(sample) && fragment.includes(ready));
      fragment=fragment.replace('vec4 bldMapGradients = vec4(0.0);',
        'vec4 bldMapGradients = vec4(0.0); vec4 bldEarlyTexel = vec4(0.0);')
        .replace(ready,ready+' bldEarlyTexel = bldMapTexture(wallMap,seed,uvDx,uvDy);')
        .replace(sample,'vec4 surface = bldEarlyTexel;');
    }
    if (round26 || round27 || mappedFacade) for (const name of ['uBldWeather','uBldOccupants']) {
      if (shader.uniforms[name]) {
        const value = ((occupantsOnly || diagnostic==='no-patina') && name === 'uBldWeather') || (weatherPair && name === 'uBldOccupants')
          ? 0 : shader.uniforms[name].value;
        fragment = fragment.replace(`uniform float ${name};`,`const float ${name} = ${value.toFixed(1)};`);
      }
    }
    if ((surfaceDusk || night32) && (key === 'bld.facade' || key === 'bld.glass')) {
      const colour = 'toSRGB(clamp(diffuseColor.rgb * light, 0.0, 1.0))';
      assert.ok(fragment.includes(colour));
      fragment = fragment.replace(colour,'clamp(vec3(totalEmissiveRadiance.rg, bld.glazing),0.0,1.0)');
    }
    if (round27 || mappedFacade) fragment = `uniform vec3 uCaptureSun;\n${fragment}`
      .replace('vec3(-0.25, 0.9, 0.35)','uCaptureSun');
    if (shader.uniforms.uBldSunIntensity && key==='bld.facade') fragment = fragment
      .replace('uniform float uBldSunIntensity;', `const float uBldSunIntensity = ${round36 ? '1.0' : '0.0'};`)
      .replace('uniform vec3 uBldSunDir;', '')
      .replace('mat3(viewMatrix)*uBldSunDir', 'normalize(uCaptureSun)');
    if (windowReview && key==='bld.facade')
      fragment = fragment.replaceAll('mat3(viewMatrix)*uBldSunDir', 'normalize(uCaptureSun)');
    if (shader.uniforms.uBldRoofTileMap) fragment = 'const mat4 viewMatrix = mat4(1.0);\n' + fragment;
    if (mappedFacade && key==='bld.facade') fragment = 'const mat4 viewMatrix = mat4(1.0);\n' + fragment
      .replace('vec4(toSRGB(clamp(diffuseColor.rgb * light, 0.0, 1.0)), surfaceID)',
        `vec4(toSRGB(clamp(diffuseColor.rgb * light +
          vec3((.89-roughnessFactor)*.075*pow(max(0.0,dot(normal,normalize(uCaptureSun+normalize(vViewPosition)))),8.0)),
          0.0, 1.0)), surfaceID)`);
    if (round38 && (key==='bld.facade' || key==='bld.facade.far')) {
      fragment = 'uniform float uCapturePaneMask;\n'+fragment.replace(/\n}$/, `
  if (uCapturePaneMask > .5) {
    float depth = floor(100.0/gl_FragCoord.w+.5);
    colour = vec4(mod(depth,256.0),mod(floor(depth/256.0),256.0),floor(depth/65536.0),surfaceID*255.0)/255.0;
  }
}`);
    }
    writeFileSync(join(directory, names[index] + '.frag'), prefix + '#define varying in\n' +
      `uniform float uNight;\nconst float surfaceID = ${surfaces[index]}.0 / 255.0;\nconst float uBldHour = ${night32 ? '20.9' : round27 || materialRound || roofscapeReview ? '11.0' : '12.5'};\n` + strip(fragment));
    writeFileSync(join(directory, names[index] + '.vert'), prefix + '#define varying out\n#define attribute in\n' +
      strip(shader.vertexShader.replaceAll('flat varying', 'flat out')));
    if (key === 'bld.facade') {
      const { data, width, image } = shader.uniforms.uBldProfiles.value;
      writeFileSync(join(directory, 'width.txt'), String(width));
      writeFileSync(join(directory, 'profile.bin'), Buffer.from((data ?? image).buffer));
      writeFacadeMaps(directory,shader.uniforms,matchedMaterialsReview ? shader.uniforms.uBldMaterialMap?.value.anisotropy : anisotropy);
    }
    if (key === 'bld.roof.tile' && shader.uniforms.uBldRoofTileMap) {
      const map=shader.uniforms.uBldRoofTileMap.value;
      const data=map.image.data ?? map.image, width=map.image.width ?? map.width;
      const depth=data.length/(width*width*4);
      writeFileSync(join(directory, 'roof-tiles.txt'), [width,depth,roofscapeReview ? map.anisotropy || 1 : 1].join(' '));
      writeFileSync(join(directory, 'roof-tiles.bin'), Buffer.from(data));
    }
    if (key === 'bld.roof.tile' && shader.uniforms.uBldRoofPatina) {
      const { data, image } = shader.uniforms.uBldRoofPatina.value;
      writeFileSync(join(directory, 'roof-patina.bin'), Buffer.from(data ?? image.data ?? image));
    }
    return ['4clip', '3linearColor', '3viewPosition', '3inputNormal', '2uv',
      ...Array.from(shader.vertexShader.matchAll(/attribute (float|vec[234]) (\w+);/g),
        ([, type, name]) => (type === 'float' ? '1' : type.at(-1)) + name)];
  });
  writeFileSync(join(directory, 'layouts.txt'), layouts.map(row => row.join(' ')).join('\n'));
  return layouts;
}

function tilesFor(pose) {
  if (pose.detail === 2) {
    const tile = { buildings: [building({ archetype: ARCH.POMBALINE_BLOCK, groundZ: 0, baseZ: 0, height: 9,
      roofHeight: 2.1 })], originX: 0, originY: 0 };
    return { e: 8, n: -7.5, tiles: [tile] };
  }
  const [e, n] = project(0, pose.lon, pose.lat), [tx, ty] = tileOf(0, e, n);
  const tiles = [];
  for (let x = tx - 2; x <= tx + 2; x++) for (let y = ty - 1; y <= ty + 2; y++) {
    const path = new URL(`data/tiles-v10/0/0/${x}/${y}.bin.gz`, root);
    if (existsSync(path)) tiles.push(decodeTile(gunzipSync(readFileSync(path))));
  }
  return { e, n, tiles };
}

function projectedMesh(meshes, layouts, pose, e, n) {
  const header = Buffer.alloc(4);
  const chunks = [header];
  const sy = Math.sin(pose.yaw), cy = Math.cos(pose.yaw);
  const sp = Math.sin(pose.pitch), cp = Math.cos(pose.pitch);
  const f = 1 / Math.tan(67 * Math.PI / 360);
  for (const { tile, mesh } of meshes) {
    const kind = kinds.indexOf(mesh.key), layout = layouts[kind];
    const stride = layout.reduce((sum, column) => sum + Number(column[0]), 0);
    const vertexCount = mesh.positions.length / 3;
    const vertices = new Float32Array(stride * vertexCount);
    const ex = tile.originX - e, nz = n - tile.originY;
    let output = 0;
    let visiblePlanes = 0;
    for (let index = 0; index < vertexCount; index++) {
      const i = index * 3;
      const x = mesh.positions[i] + ex, y = mesh.positions[i + 1] - pose.h, z = mesh.positions[i + 2] + nz;
      const horizontal = sy * x + cy * z;
      const right = cy * x - sy * z, up = cp * y + sp * horizontal;
      const w = -cp * horizontal + sp * y;
      const clipX = right * f * cameraHeight / cameraWidth, clipY = up * f;
      if (clipX >= -w) visiblePlanes |= 1;
      if (clipX <= w) visiblePlanes |= 2;
      if (clipY >= -w) visiblePlanes |= 4;
      if (clipY <= w) visiblePlanes |= 8;
      if (w >= .1) visiblePlanes |= 16;
      vertices.set([clipX, clipY, w - .2, w, 1, 1, 1, -right, -up, w,
        mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]], output);
      if (mesh.colors) for (let c = 0; c < 3; c++) vertices[output + 4 + c] = mesh.colors[i + c] / 255;
      if (mesh.uvs) vertices.set(mesh.uvs.subarray(index * 2, index * 2 + 2), output + 13);
      else if (mesh.key === 'bld.roof.flat' || roofscapeReview && mesh.key === 'bld.roof.tile.far') {
        vertices[output + 13] = mesh.positions[i];
        vertices[output + 14] = mesh.positions[i + 2];
      }
      const anchored = mesh.key === 'bld.detail' || mesh.attrs?.aRoofDetail?.array[index] >= 128;
      if (anchored) {
        vertices[output + 13] += ex;
        vertices[output + 14] += nz;
      }
      output += 15;
      for (const name of layout.slice(5)) {
        const attribute = mesh.attrs?.[name.slice(1)];
        const itemSize = Number(name[0]);
        if (attribute) for (let c = 0; c < attribute.itemSize; c++)
          vertices[output + c] = attribute.array[index * attribute.itemSize + c];
        if (name === '1aCaptureElevation') vertices[output] = mesh.positions[i+1];
        if (name === '4aLegacyPaint') vertices[output + 3] = mesh.attrs?.aAuditOwner?.array[index] ?? 0;
        if (anchored && name === '1aRoofFinish' && vertices[output] >= 32768) {
          vertices[output] -= pose.h * 8;
        }
        output += itemSize;
      }
    }
    if (visiblePlanes !== 31) continue;
    const batch = Buffer.alloc(12);
    batch.writeInt32LE(kind);
    batch.writeInt32LE(-mesh.indices.length, 4);
    batch.writeInt32LE(vertexCount, 8);
    chunks.push(batch, Buffer.from(vertices.buffer), Buffer.from(mesh.indices.buffer, mesh.indices.byteOffset, mesh.indices.byteLength));
  }
  header.writeInt32LE((chunks.length - 1) / 3);
  return Buffer.concat(chunks);
}

const luma = (rgba, i) => .2126 * rgba[i] + .7152 * rgba[i + 1] + .0722 * rgba[i + 2];
const pixel = (x, y) => 4 * (x + (cameraHeight - 1 - y) * cameraWidth);
function round38Readback(before,after) {
  const delta = new Uint32Array(256);
  let count=0, sum=0, signed=0;
  for (let i=0;i<before.length;i+=4) if (before[i+3]===(compact38 ? 33 : 32) && after[i+3]===before[i+3]) {
    const change=luma(after,i)-luma(before,i);
    delta[Math.round(Math.abs(change))]++;
    count++;
    sum+=Math.abs(change);
    signed+=change;
  }
  let rank=0, p95=0;
  for (;p95<255;++p95) {
    rank+=delta[p95];
    if (rank>=count*.95) break;
  }
  return {facadePixels:count,meanDelta:count ? signed/count : null,meanAbsoluteDelta:count ? sum/count : null,
    p95Delta:count ? p95 : null};
}

function residentRoofReadback(before,after) {
  const roof = type=>type===64 || type===128 || type===129;
  let roofPixels=0, roofChanged=0, roofMoreThan20=0;
  for (let i=0;i<after.length;i+=4) if (roof(after[i+3]) || roof(before[i+3])) {
    roofPixels++;
    const difference=Math.abs(luma(after,i)-luma(before,i));
    roofChanged+=Number(difference>.001);
    roofMoreThan20+=Number(difference>20);
  }
  return {roofPixels,roofChanged,roofMoreThan20};
}

function visibleResidentRoofs(records,pose,e,n) {
  const counts={};
  const sy=Math.sin(pose.yaw), cy=Math.cos(pose.yaw), sp=Math.sin(pose.pitch), cp=Math.cos(pose.pitch);
  const span=Math.tan(67*Math.PI/360);
  for (const {kind,x,y,h} of records) {
    const dx=x-e, dy=h-pose.h, dz=n-y;
    const along=sy*dx+cy*dz, right=cy*dx-sy*dz, up=cp*dy+sp*along;
    const depth=-cp*along+sp*dy;
    if (depth>0 && Math.abs(up)<depth*span && Math.abs(right)<depth*span*cameraWidth/cameraHeight)
      counts[kind]=(counts[kind] ?? 0)+1;
  }
  return counts;
}

function writeRound38Report(name, values) {
  const dir=new URL(`./${surfaceProofDirectory}/`,import.meta.url);
  mkdirSync(dir,{recursive:true});
  const report=new URL(name+'.json',dir);
  const previous=existsSync(report) ? JSON.parse(readFileSync(report)) : {};
  writeFileSync(report,JSON.stringify({...previous,...values},null,2)+'\n');
}

function dollyDepth(bytes,x,y) {
  const i=pixel(x,y);
  return bytes[i+3]===(compact38 ? 33 : 32) ?
    (bytes[i]+256*bytes[i+1]+65536*bytes[i+2])*.01 : null;
}

function dollyTracking(views,read,maskName) {
  const width=cameraWidth, height=cameraHeight, f=1/Math.tan(67*Math.PI/360);
  const reports={};
  for (const name of ['lisboa-rua-augusta','porto-santa-catarina']) {
    const poses=views.map(view=>view.pose).filter(pose=>pose.name.startsWith(name)).sort((a,b)=>a.distance-b.distance);
    if (poses[0]?.distance !== 0) continue;
    const base=read('baseline',maskName(poses[0].name));
    const points=[];
    for (let y=80;y<height-90;y+=22) for (let x=96;x<width-95;x+=22) {
      const depth=dollyDepth(base,x,y);
      if (depth && depth<135) points.push({x,y,depth});
    }
    let previous;
    for (const pose of poses) {
      const mask=read('baseline',maskName(pose.name));
      const before=read('baseline',pose.name),after=read('candidate',pose.name);
      const candidate=new Map(), transitions=[];
      let minimum=Infinity, maximum=0;
      const rise=pose.h-poses[0].h;
      const pitchSin=Math.sin(pose.pitch), pitchCos=Math.cos(pose.pitch);
      for (const point of points) {
        const depth=point.depth+pitchCos*pose.distance-pitchSin*rise;
        const x=Math.floor(width*.5+(point.x+.5-width*.5)*point.depth/depth);
        const y=Math.floor(height*.5+((point.y+.5-height*.5)*point.depth+
          (pitchSin*pose.distance+pitchCos*rise)*f*height*.5)/depth);
        if (x<1 || x>=width-1 || y<1 || y>=height-1) continue;
        const ownerDepth=dollyDepth(mask,x,y);
        if (ownerDepth===null || Math.abs(ownerDepth-depth)>Math.max(.09,.0027*depth)) continue;
        const i=pixel(x,y);
        const delta=luma(after,i)-luma(before,i);
        candidate.set(point,delta);
        if (previous?.samples.has(point)) transitions.push(Math.abs(delta-previous.samples.get(point)));
        minimum=Math.min(minimum,depth);
        maximum=Math.max(maximum,depth);
      }
      transitions.sort((a,b)=>a-b);
      reports[pose.name]={tracked:candidate.size,common:transitions.length,surfaceDepth:candidate.size ? [minimum,maximum] : null,
        since:previous?.distance ?? null,p95MotionResidual:transitions.length ?
          transitions[Math.ceil(transitions.length*.95)-1] : null};
      previous={distance:pose.distance,samples:candidate};
    }
  }
  return reports;
}

function measures(bytes, before, withoutCap, name) {
  const edge = new Float64Array(220);
  const aerial = name === 'baixa-noon';
  const region = aerial ? (x, y) => x >= 700 && x < 920 && y >= 540 && y < 650 :
    (x, y) => x >= 300 && x < 980 && y < 380;
  let strict = 0, foreground = 0;
  let changed = 0, cropChanged = 0, roofCount = 0, sum = 0, squares = 0;
  let capCount = 0, capContrast = 0, detailPixels = 0;
  const changedSurfaces = {};
  for (let y = 0; y < cameraHeight; y++) for (let x = 0; x < cameraWidth; x++) {
    const i = pixel(x, y), type = bytes[i + 3];
    if (type !== 255 || before[i+3] !== 255) foreground++;
    if (Math.abs(luma(bytes,i)-luma(before,i)) > 20) strict++;
    if (type === 192) detailPixels++;
    if (bytes[i] !== before[i] || bytes[i + 1] !== before[i + 1] || bytes[i + 2] !== before[i + 2]) {
      changed++;
      cropChanged += Number(region(x, y));
      changedSurfaces[type] = (changedSurfaces[type] ?? 0) + 1;
    }
    if (aerial && region(x, y) && before[i + 3] === 64 && luma(before, i) - luma(withoutCap, i) > 5) {
      capCount++;
      const excess = Math.max(0, luma(bytes, i) - luma(withoutCap, i));
      capContrast += excess;
      edge[x - 700] = Math.max(edge[x - 700], excess);
    }
    if (type !== 128) continue;
    const value = luma(bytes, i);
    roofCount++;
    sum += value;
    squares += value * value;
  }
  const rms = Math.sqrt(edge.slice(1).reduce((sum, value, i) => sum + (value - edge[i]) ** 2, 0) / (edge.length - 1));
  return { dashRms: aerial ? rms : undefined, capCount, creamExcess: capContrast / Math.max(1, capCount),
    strict, foreground, framePct: strict*100/(cameraWidth*cameraHeight), visiblePct: strict*100/Math.max(1,foreground),
    changed, cropChanged, changedSurfaces, detailPixels, pitchedPixels: roofCount,
    pitchedLumaSD: roofCount ? Math.sqrt(squares / roofCount - (sum / roofCount) ** 2) : null };
}

function modernDistanceMeasures(read,pose) {
  const rect=[900,480,760,480];
  const [left,top,width,height]=rect;
  const a=read('baseline',pose.name), b=read('candidate',pose.name);
  let samples=0, changed=0, squares=0;
  for (let y=top; y<top+height; y++) for (let x=left; x<left+width; x++) {
    const at=pixel(x,y);
    if (a[at+3]!==32 || b[at+3]!==32) continue;
    const difference=luma(b,at)-luma(a,at);
    changed+=Number(Math.abs(difference)>=5);
    squares+=difference*difference;
    samples++;
  }
  assert.ok(samples>2000,pose.name+' facade probe area');
  return {name:pose.name,owner:pose.owner,distance:pose.distance,rect,samples,
    changedFive:changed,fractionFive:Number((changed/samples).toFixed(4)),
    lumaRms:Number(Math.sqrt(squares/samples).toFixed(3))};
}

function offsetPrograms(packet, amount, layouts) {
  const strides=layouts.split('\n').map(line=>line.split(' ').reduce((sum,column)=>sum+Number(column[0]),0));
  const draws=packet.readInt32LE();
  for (let i=0,offset=4; i<draws; i++) {
    const kind=packet.readInt32LE(offset), indices=-packet.readInt32LE(offset+4), vertices=packet.readInt32LE(offset+8);
    packet.writeInt32LE(kind+amount,offset);
    offset+=12+vertices*strides[kind]*4+indices*4;
  }
}

function packetDraws(file) {
  const fd = openSync(file,'r');
  try {
    const header = Buffer.alloc(4);
    assert.equal(readSync(fd,header),header.length);
    return header.readInt32LE();
  } finally { closeSync(fd); }
}

function submittedRoofBatches(file, layouts) {
  const counts = {};
  const fd = openSync(file,'r');
  const header = Buffer.alloc(12);
  try {
    assert.equal(readSync(fd,header,0,4,0),4);
    const draws = header.readInt32LE();
    let offset = 4;
    for (let i=0; i<draws; i++) {
      assert.equal(readSync(fd,header,0,12,offset),12);
      const kind = header.readInt32LE();
      const indices = -header.readInt32LE(4);
      const vertices = header.readInt32LE(8);
      offset += 12 + 4*(indices + vertices*layouts[kind].reduce((n,c)=>n+Number(c[0]),0));
      const key = kinds[kind];
      if (!key.startsWith('bld.roof.') && key !== 'bld.detail') continue;
      const row = counts[key] ??= {draws:0,triangles:0,vertices:0};
      row.draws++;
      row.triangles += indices/3;
      row.vertices += vertices;
    }
    return {draws,batches:counts};
  } finally { closeSync(fd); }
}

function streamPairedPackets(target, files, counts, layouts, samePrograms) {
  const output = openSync(target,'w');
  const header = Buffer.alloc(4), batch = Buffer.alloc(12), buffer = Buffer.alloc(1024*1024);
  const hash = createHash('sha256');
  try {
    header.writeInt32LE(counts[0]+counts[1]);
    writeSync(output,header);
    for (const [i,file] of files.entries()) {
      const input = openSync(file,'r');
      const strides = layouts[i].split('\n').map(line=>line.split(' ').reduce((n,c)=>n+Number(c[0]),0));
      try {
        assert.equal(readSync(input,header),header.length);
        if (i===0) hash.update(header);
        for (let draw=0; draw<counts[i]; draw++) {
          assert.equal(readSync(input,batch),batch.length);
          const program = batch.readInt32LE(0);
          let bytes = 4*(batch.readInt32LE(8)*strides[program]-batch.readInt32LE(4));
          if (i===0) hash.update(batch);
          if (i===1 && !samePrograms) batch.writeInt32LE(program+names.length);
          writeSync(output,batch);
          while (bytes>0) {
            const length = Math.min(buffer.length,bytes);
            assert.equal(readSync(input,buffer,0,length,null),length);
            if (i===0) hash.update(buffer.subarray(0,length));
            writeSync(output,buffer,0,length);
            bytes -= length;
          }
        }
        assert.equal(readSync(input,header),0);
      } finally { closeSync(input); }
    }
  } finally { closeSync(output); }
  return hash.digest('hex');
}

function addPairedProfile(before, after, name) {
  const filename = (name ?? 'baixa-noon')+'.triangles';
  const files = [join(before,filename),join(after,filename)];
  const [a,b] = completeOpeningReview ? [] : files.map(file=>readFileSync(file));
  const [split,draws] = completeOpeningReview ? files.map(packetDraws) : [a.readInt32LE(),b.readInt32LE()];
  if (name && !compact38 && !round39) assert.ok(a.equals(b), 'Paired shader profiling must use identical batches');
  if (compact38 && !round39) assert.equal(draws,split,'Compact draw counts must match in the paired profile');
  if (roofscapeReview) assert.equal(draws,split,'Roof additions must preserve the frame draw counts');
  else if (allWindowReview) assert.equal(draws,split,'Window reveals must preserve the frame draw counts');
  else if (round39) assert.ok(draws-split<=2,'Resident fittings exceed the two-draw increase budget');
  const layouts = readFileSync(join(after, 'layouts.txt'), 'utf8');
  const beforeLayout = join(before, 'layouts.txt');
  const current=readFileSync(beforeLayout, 'utf8');
  const shaderFiles = names.flatMap(name => [`${name}.vert`, `${name}.frag`]);
  const samePrograms = allWindowReview && !matchedMaterialsReview && current === layouts && shaderFiles.every(file =>
    readFileSync(join(before,file)).equals(readFileSync(join(after,file))));
  const paired = (name ?? 'baixa-noon')+'-paired';
  const pairedFile = join(before,paired+'.triangles');
  let packetHash;
  if (completeOpeningReview) packetHash = streamPairedPackets(pairedFile,files,[split,draws],
    [current.split('\n').slice(0,names.length).join('\n'),layouts],samePrograms);
  else {
    if (!samePrograms) offsetPrograms(b,names.length,layouts);
    const header = Buffer.alloc(4);
    header.writeInt32LE(split + draws);
    writeFileSync(pairedFile,Buffer.concat([header,a.subarray(4),b.subarray(4)]));
  }
  writeFileSync(join(before, name ? paired+'.split' : 'profile-frame.txt'), String(split));
  if (name) writeFileSync(join(before,paired+'.sun.bin'),readFileSync(join(before,name+'.sun.bin')));
  if (name) writeFileSync(join(before,paired+'.camera.bin'),readFileSync(join(before,name+'.camera.bin')));
  if (name && round44) writeFileSync(join(before,paired+'.season.bin'),readFileSync(join(before,name+'.season.bin')));
  if (inlandProfile || regionalProfile || round22Profile || round23Profile || round47 && !compact38)
    writeFileSync(join(before, 'profile-repeat.txt'), '3');
  if (!samePrograms) {
      if (!name || current.split('\n').length===names.length) writeFileSync(beforeLayout,current+'\n'+layouts);
    for (const file of shaderFiles) writeFileSync(join(before, `paired-${file}`),readFileSync(join(after,file)));
  }
  if (roofscapeReview) {
    for (const group of [['roof-tiles.txt','roof-tiles.bin'],['roof-patina.bin']]) {
      if (!existsSync(join(after,group[0]))) continue;
      const payload = group.map(file=>readFileSync(join(after,file)));
      const changed = group.some((file,i)=>!existsSync(join(before,file)) ||
        !payload[i].equals(readFileSync(join(before,file))));
      if (changed) for (const [i,file] of group.entries())
        writeFileSync(join(before,`paired-${file}`),payload[i]);
    }
  } else writeFileSync(join(before, 'roof-patina.bin'), readFileSync(join(after, 'roof-patina.bin')));
  if (name) {
    const files = existsSync(join(after,'facade-packed.txt')) ? ['facade-packed.txt','facade-packed.bin'] :
      ['facade-maps.txt','facade-albedo.bin','facade-response.bin'];
    for (const file of files) {
      const current = readFileSync(join(after,file));
      if (streetSurfaceReview) writeFileSync(join(before,`paired-${file}`),current);
      else if (round38) assert.ok(current.equals(readFileSync(join(before,file))), 'R38 uses the same facade atlas');
      else writeFileSync(join(before,file),current);
    }
  }
  if (name) return packetHash ?? createHash('sha256').update(a).digest('hex');
}

function addThreeVersionProfile(inputs, name) {
  const before=inputs.get('baseline');
  const model=[before,inputs.get('middle'),inputs.get('candidate')];
  const packet=model.map(dir=>readFileSync(join(dir,name+'.triangles')));
  const hash=createHash('sha256').update(packet[0]).digest('hex');
  const counts=packet.map(b=>b.readInt32LE());
  assert.ok(packet.every(b=>b.equals(packet[0])),name+' identical profile batches');
  const layout=model.map(dir=>readFileSync(join(dir,'layouts.txt'),'utf8').split('\n').slice(0,names.length).join('\n'));
  assert.ok(layout.every(a=>a===layout[0]),name+' profile layouts');
  for (const [i,prefix] of ['paired','third'].entries()) {
    offsetPrograms(packet[i+1],names.length*(i+1),layout[i+1]);
    for (const shader of names) for (const ext of ['vert','frag']) {
      const file=`${shader}.${ext}`;
      writeFileSync(join(before,`${prefix}-${file}`),readFileSync(join(model[i+1],file)));
    }
  }
  const combined=name+'-paired';
  const header=Buffer.alloc(4);
  header.writeInt32LE(counts.reduce((sum,n)=>sum+n,0));
  writeFileSync(join(before,combined+'.triangles'),Buffer.concat([header,...packet.map(p=>p.subarray(4))]));
  writeFileSync(join(before,combined+'.variants'),counts.join(' '));
  for (const suffix of ['.sun.bin','.camera.bin']) {
    const data=model.map(dir=>readFileSync(join(dir,name+suffix)));
    assert.ok(data.every(value=>value.equals(data[0])),name+' profile lighting and camera');
    writeFileSync(join(before,combined+suffix),data[0]);
  }
  writeFileSync(join(before,'layouts.txt'),layout.join('\n'));
  for (const [i,files] of [
    [1,['facade-maps.txt','facade-albedo.bin','facade-response.bin']],
    [2,['facade-packed.txt','facade-packed.bin','roof-tiles.txt','roof-tiles.bin']],
  ]) for (const file of files) if (existsSync(join(model[i],file)))
    writeFileSync(join(before,file),readFileSync(join(model[i],file)));
  if (existsSync(join(model[1],'facade-packed.txt'))) for (const ext of ['txt','bin'])
    writeFileSync(join(before,'middle-facade-packed.'+ext),readFileSync(join(model[1],'facade-packed.'+ext)));
  return hash;
}

// Paired crops use identical integer zoom for both versions at each range.
function proof(read) {
  const size = 400, width = size*2, height = size*3;
  const rows = Buffer.alloc((1+3*width)*height);
  for (const [row,label] of (belts ? ['render','postwar','recent'] : north ? ['works','villa','flats'] : regional ? ['alentejo','granite','azores'] : fronts ? ['alfama','coimbra','funchal'] : houses ? ['ribatejo','granite','madeira'] : ['avenidas','suburb','office']).entries()) {
    for (const [col,tag] of ['baseline','candidate'].entries()) {
      const rgba = read(tag,label+'-'+(fronts ? [10,50,200] : [50,200,400])[row]);
      for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
        const zoom = (fronts ? [1,2,7] : houses ? [2,8,16] : [1,3,6])[row];
        const src = pixel(cameraWidth/2+Math.floor((x-size/2)/zoom),
          cameraHeight/2+Math.floor((y-size/2)/zoom));
        const out = (row*size+y)*(1+3*width)+1+3*(col*size+x);
        if (rgba[src+3] === 255) rows.fill(211,out,out+3);
        else rgba.copy(rows,out,src,src+3);
      }
    }
  }
  writeProof(belts ? 'belt-proof.png' : north ? 'north-proof.png' : regional ? 'regional-proof.png' : fronts ? 'front-proof.png' : houses ? 'house-proof.png' : 'modern-proof.png',rows,width,height);
}

function townProof(read,index,name='baixa-noon') {
  if (round47 && !round49 && compact38 && !['feitosa-roofscape-150m','olhao-resident-roofs','moncarapacho-150m'].includes(name)) return;
  const tags = facadeAudit ? ['master','baseline','candidate'] : ['baseline','candidate'];
  const column = roof720 || roofscapeReview ? 1280 : 640, width=column*tags.length;
  const height=roof720 || roofscapeReview ? 720 : 360,rows=Buffer.alloc((width*3+1)*height);
  const crop = regional21 && (name.endsWith('-granary') || name === 'solar-panel-fixture') ||
    (round22 || round23) && name.endsWith('-stair');
  const scale = roof720 ? 1 : roofscapeReview || crop ? 2 : 4;
  const offsetX = crop ? cameraWidth/4 : 0, offsetY = crop ? cameraHeight/4 : 0;
  for(const [col,tag] of tags.entries()){
    const rgba=read(tag,name);
    for(let y=0;y<height;y++)for(let x=0;x<column;x++){
      const out=y*(1+3*width)+1+3*(col*column+x);
      for(let c=0;c<3;c++){
        let sum=0;
        for(let j=0;j<scale;j++)for(let i=0;i<scale;i++)
          sum+=rgba[pixel(offsetX+scale*x+i,offsetY+scale*y+j)+c];
        rows[out+c]=Math.round(sum/(scale*scale));
      }
    }
  }
  const file = round32 ? `${round36 ? surfaceProofDirectory : round34 ? 'r34' : round33 ? 'r33' : 'r32'}/${name}.png` : round31 ? `r31/${name}.png` : round30 ? `r30/${name}.png` : round29 ? `r29/${name}.png` : round28 ? `r28/${name}.png` : round27 ? `r27/${name}.png` : round26 ? `r26/${name}.png` : facadeAudit ? `${auditDirectory}/${name}.png` : round23 ? `r23/${name}.png` : round22 ? `r22/${name}.png` : regional21 ? `r21/${name}.png` : inland20 ? `r20/${name}.png` : southern19 ? `r19/${name}.png` :
    (metro18?'r18/':metro17?'r17/':metro?'r16/':village?'r15/':islands?'r14/':large?'r13/':farms?'r12/':coast?'r11/':flight?'r10/':districts?'r9/':'')+'town-proof-'+index+'.png';
  writeProof(round39 && compact38 ? file.replace(/\.png$/, '-compact.png') : file,rows,width,height);
}

// Native-resolution crops from the same absolute poses. The street crop
// covers laundry and sill runoff. The aerial crops isolate roof equipment.
const metro17Crops = new Map([
  [0, ['street-detail', 844, 618, 744, 595]],
  [1, ['aerial-antenna', 1376, 548, 510, 305]],
  [11, ['aerial-tank', 1070, 488, 510, 320]],
]);

const metro18Crops = new Map([
  [0, ['street-laundry', 844, 618, 744, 595]],
  [4, ['amorosa-stone', 42, 845, 848, 312]],
  [8, ['seixal-bands', 395, 262, 600, 748]],
]);

const allWindowCrops = new Map([
  ['odivelas-facades-street', ['amorosa-pink-detail', 25, 30, 440, 640]],
  ['odivelas-amorosa-down-street', ['amorosa-across-avenue-detail', 518, 272, 262, 152]],
  ['amadora-rua-macau-facades-street', ['quinta-nova-detail', 275, 392, 260, 183]],
  ['setubal-bela-vista-estate-street', ['bela-vista-detail', 616, 107, 656, 438]],
  ['lisboa-graca-street', ['graca-townhouse-detail', 420, 170, 440, 360]],
]);

function metroCrop(read, name, [file, left, top, size, height], proofDirectory = metro18 ? 'r18' : 'r17') {
  const width = size * 2, stride = width * 3 + 1;
  const rows = Buffer.alloc(stride * height);
  for (const [col,tag] of ['baseline','candidate'].entries()) {
    const rgba = read(tag,name);
    for (let y=0; y<height; y++) for (let x=0; x<size; x++) {
      const src = pixel(left+x,top+y);
      rgba.copy(rows,stride*y + 1 + 3*(col*size+x),src,src+3);
    }
  }
  writeProof(`${proofDirectory}/${file}.png`,rows,width,height);
}

// Pixel probes sit inside the visible stone floor and painted stair
// shaft and follow the same inherited pose in both comparison images.
const facadeProbes = new Map([
  [4, [{ label: 'Amorosa plinth', rect: [42, 249, 119, 270], minRetained: .98, maxBrighter: .01 }]],
  [8, [
    { label: 'Seixal ground band', rect: [132, 218, 183, 226], minRetained: .99, maxBrighter: .01 },
    // The full height of the riser includes new shutter and sill details.
    { label: 'Seixal stair band', rect: [116, 95, 137, 184], minRetained: .80, maxBrighter: .10 },
  ]],
]);

function assertFacadeProbe(read, name, {label, rect: [left, top, right, bottom], minRetained, maxBrighter}) {
  const before=read('baseline',name), after=read('candidate',name);
  let samples=0, matched=0, brighter=0, sum=0;
  for (let y=top*4; y<bottom*4; y++) for (let x=left*4; x<right*4; x++) {
    const i=pixel(x,y);
    if (before[i+3]!==32 || after[i+3]!==32) continue;
    const change=luma(after,i)-luma(before,i);
    matched+=Number(Math.abs(change)<=2);
    brighter+=Number(change>5);
    sum+=change;
    samples++;
  }
  assert.ok(samples>=1000, label+' is visible in both views');
  const retained=matched/samples, brightened=brighter/samples;
  assert.ok(retained>=minRetained, label+' retained luminance '+retained);
  assert.ok(brightened<=maxBrighter, label+' brighter fraction '+brightened);
  console.log(JSON.stringify({probe:label,samples,retained,brighter:brightened,delta:sum/samples}));
}

function writeProof(file,rows,width,height) {
  function chunk(name,data) {
    const bytes = Buffer.alloc(data.length+12);
    bytes.writeUInt32BE(data.length);
    bytes.write(name,4);
    data.copy(bytes,8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
    return bytes;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height,4);
  header[8]=8; header[9]=2;
  writeFileSync(new URL(file,import.meta.url),Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]));
}

const temp = realpathSync(tmpdir());
const directory = mkdtempSync(join(temp, 'w223-roofscape-'));
const quote = value => "'" + value.replaceAll("'", "''") + "'";
roofReadback: try {
  const tags = profile29 || profile30 || profile31 || profile32 ? ['baseline','middle','candidate'] : facadeAudit ? ['master', 'baseline', 'candidate'] : parity || round39 ? ['baseline', 'candidate'] :
    ['baseline', 'no-boxes', 'no-cap', 'no-shader-cornice', 'geometry-only', 'candidate'];
  // These comparisons use identical programs. Compile them once and keep
  // each variant distinct by naming its scene files.
  const sharedReview = completeOpeningReview && !matchedMaterialsReview && !profile38;
  const shared = sharedReview || !round22 && !round23 && !facadeAudit && !round26 && !round27 &&
    !materialRound && (metro || sameTree && !pairedTownProfile) ? mkdtempSync(join(directory, 'comparison-')) : null;
  const inputs = new Map(tags.map(tag => [tag, shared ?? mkdtempSync(join(directory, tag + '-'))]));
  const equipmentFrames = new Map();
  const roofFrames = new Map();
  if (nocturnal30) for (const path of inputs.values()) writeFileSync(join(path,'profile-night.txt'),'1');
  const maskName = name => `${name}-pane-mask-r24`;
  const sceneName = (tag, name) => shared ? tag + '-' + name : name;
  let sharedLayout;
  const read = (tag, name) => readFileSync(join(inputs.get(tag), sceneName(tag,name) + '.rgba'));
  const projected = modern ? [] : poses.map(pose => ({ pose, ...tilesFor(pose) }));
  if (blocks) {
    // Optical axis intersects the centre of the street wall. Distances are
    // slant ranges. Street poses also check oblique incidence at eye height.
    for (const [label,style,year,seed] of belts ? [
      ['alentejo',STYLE.ALENTEJO_WHITE,1930,1537],['postwar',STYLE.LISBOA_MODERN,1963,1024],
      ['render',STYLE.SUBURBAN_GENERIC,1983,2461],['recent',STYLE.MINHO_GRANITE,2007,105967]
    ] : north ? [
      ['works',STYLE.MINHO_GRANITE,1984,1537],['villa',STYLE.MINHO_GRANITE,1983,734],
      ['flats',STYLE.MINHO_GRANITE,1993,2046],['showroom',STYLE.MINHO_GRANITE,1996,728]
    ] : regional ? [
      ['alentejo',STYLE.ALENTEJO_WHITE,1930,1537],['algarve',STYLE.ALGARVE,1946,5535],
      ['granite',STYLE.MINHO_GRANITE,1940,2046],['tras',STYLE.TRAS_OS_MONTES,1932,2795081],
      ['madeira',STYLE.MADEIRA,1976,2571],['azores',STYLE.AZORES,1942,7313951],
      ['postwar',STYLE.LISBOA_MODERN,1963,1024]] : fronts ? [['alfama',STYLE.LISBOA_ALFAMA_MOURARIA,1880,2795081],
      ['coimbra',STYLE.COIMBRA,1912,1938082],['funchal',STYLE.MADEIRA,1896,7313951]] :
      houses ? [['ribatejo',STYLE.OESTE_RIBATEJO,1982,1537],
      ['granite',STYLE.BEIRA_GRANITE,1968,2046],['madeira',STYLE.MADEIRA,1998,2571]] :
      [['avenidas',STYLE.LISBOA_MODERN,1963,1024],
      ['suburb',STYLE.SUBURBAN_GENERIC,1987,64],['office',STYLE.PORTO_MODERN,2012,193]]) {
      const office = label === 'office';
      const south = ['alentejo','algarve'].includes(label);
      const postwar = label === 'postwar' || label === 'flats';
      const flat = label === 'algarve' || postwar;
      const half = label === 'villa' ? 6 : label === 'flats' ? 24 : 18;
      const b = belts ? building({style,seed,caop:{municipalityCode:south?'0209':postwar?'1106':label==='render'?'1115':'0303'},
        tags:{building:south?'house':'apartments',start_date:String(year)},
        archetype:south?ARCH.DETACHED_HOUSE:ARCH.MODERN_APARTMENT,
        flags:south||postwar ? 0 : BF.HAS_SHOPS,levels:south?1:postwar?6:9,height:south?5.3:postwar?18:28.2,
        groundZ:0,baseZ:0,roofShape:south?ROOF.HIPPED:ROOF.FLAT,roofHeight:south?1.65:0,material:MAT.PLASTER,
        ring:south ? Float32Array.of(-7,0,7,0,7,10,-7,10) : postwar ? Float32Array.of(-7,0,7,0,7,10,-7,10) :
          Float32Array.of(-15,0,15,0,15,17,-15,17)
      }) : north ? building({style,seed,caop:{municipality:'Paredes'},tags:{building:{
        works:'industrial',showroom:'retail',villa:'detached',flats:'apartments'}[label]},
        archetype:{works:ARCH.INDUSTRIAL_SHED,showroom:ARCH.RETAIL_BOX,villa:ARCH.DETACHED_HOUSE,flats:ARCH.MODERN_APARTMENT}[label],
        flags:BF.HEIGHT_ESTIMATED,levels:postwar ? 5 : label==='villa' ? 2 : 1,
        height:postwar ? 15.6 : 8.1,groundZ:0,baseZ:0,roofShape:label==='villa' ? ROOF.HIPPED : ROOF.FLAT,
        roofHeight:label==='villa' ? 1.8 : 0,ring:Float32Array.of(-half,0,half,0,half,14,-half,14)
      }) : regional ? building({style,seed,tags:{start_date:String(year)},
        archetype:postwar ? ARCH.MODERN_APARTMENT : ['granite','tras'].includes(label) ? ARCH.RURAL_HOUSE : ARCH.DETACHED_HOUSE,
        flags:0,levels:postwar ? 6 : south ? 1 : 2,height:postwar ? 18 : south ? flat ? 3.94 : 5.3 : 8.6,
        groundZ:0,baseZ:0,roofShape:flat ? ROOF.FLAT : ROOF.HIPPED,roofHeight:flat ? 0 : south ? 1.65 : 2.2,
        material:MAT.PLASTER,ring:Float32Array.of(-7,0,7,0,7,10,-7,10) }) : fronts ? building({ style,seed,tags:{start_date:String(year)},archetype:ARCH.HISTORIC_TOWNHOUSE,
        flags:label === 'coimbra' ? BF.HISTORIC | BF.HAS_SHOPS : BF.HISTORIC,
        levels:4,height:14.8,groundZ:0,baseZ:0,roofShape:ROOF.HIPPED,roofHeight:2.4,
        ring:Float32Array.of(-5,0,5,0,5,12,-5,12) }) : houses ? building({ style, seed, tags:{start_date:String(year)},
        archetype: label === 'granite' ? ARCH.RURAL_HOUSE : ARCH.DETACHED_HOUSE,
        flags:0,levels:2,height:8.6,baseZ:0,groundZ:0,roofShape:ROOF.HIPPED,roofHeight:2.2,
        ring:Float32Array.of(-7,0,7,0,7,10,-7,10) }) : building({ style, seed, tags:{ start_date:String(year) },
        archetype: office ? ARCH.CONTEMPORARY : ARCH.MODERN_APARTMENT,
        material: office ? MAT.GLASS : MAT.AUTO, flags:0, levels:8, height:24,
        baseZ:0,groundZ:0,roofShape:ROOF.FLAT,roofHeight:0,
        ring:Float32Array.of(-15,0,15,0,15,18,-15,18) });
      const tile = { level:0,zone:regional && label === 'azores' ? 4 : regional && label === 'madeira' ? 1 : 0,x:0,y:0,originX:0,originY:0,size:512,buildings:[b],
        roads:[{ cls:label === 'suburb' ? ROAD.RESIDENTIAL : ROAD.SECONDARY,
          flags:0,width:7,pts:Float32Array.of(-28,-8,28,-8) }] };
      for (const d of fronts ? [5,10,30,50,60,200] : [5,15,30,50,60,200,400]) {
        const street = (d < 50 && d !== 10) || d === 60;
        const yaw = street ? -.46 : -.21, pitch = street ? .13 : d === 10 ? regional && !postwar && (!belts || south) ? -.035 : .28 : -.32;
        const h = (street ? 1.7 : (regional ? postwar ? 7.5 : south ? 2 : belts ? 8.5 : 3.2 : fronts ? 6.2 : houses ? 3.2 : 12)-d*Math.sin(pitch));
        projected.push({ pose:{name:label+'-'+d,h,yaw,pitch}, tiles:[tile],
          e:d*Math.sin(yaw)*Math.cos(pitch), n:-d*Math.cos(yaw)*Math.cos(pitch) });
      }
    }
  } else if (modern) {
    const indices = metro || sameTree ? process.argv.at(-1).split(',').map(Number) : [Number(process.argv.at(-1))];
    if (pairedTownProfile) assert.ok(indices.length === 1 && !process.argv.includes('--proof'),
      'Profile one town view at a time without --proof');
    const sampleCameras = (file) => JSON.parse(readFileSync(new URL(`tools/qa/cameras/${file}.json`,root)));
    const graniteReferences = ['guimaraes-oliveira','porto-santa-catarina','porto-cais-ribeira','braga-rua-souto'];
    const dollySteps = [0,20,27,28,29,39,40,41,75,76,77,107,108,109,149,150,151,200,250,300];
    const townCameras = roofscapeReview ? [
      ...sampleCameras('buildings-sample-r57'),
      ...(roofPatinaReview ? sampleCameras('buildings-sample-r49').filter(pose=>pose.name==='setubal-bela-vista-estate-street') : []),
    ] : round39 ? [
      ...sampleCameras('buildings-dolly-r38').map(camera=>({...camera,name:camera.name+'-200',distance:200})),
      ...sampleCameras(qualityTierReview ? 'buildings-sample-r54' : allWindowReview ? 'buildings-sample-r53' : historicReview ? 'buildings-sample-r50-historic' : round49 ? 'buildings-sample-r49' : round48 ? 'buildings-sample-r48' : round47 ? 'buildings-sample-r47' : round46 ? 'buildings-sample-r46' : round45 ? 'buildings-sample-r45' : round44 ? 'buildings-sample-r44' : round43 ? 'buildings-sample-r43' : round42 ? 'buildings-sample-r42' : 'buildings-sample-r39'),
      ...(windowReview && !allWindowReview ? sampleCameras('buildings-sample-r43').filter(pose=>pose.name.endsWith('-street')) : []),
      ...(facadeReview && !allWindowReview ? sampleCameras('buildings-sample-r52') : []),
      ...(estateReview ? sampleCameras('buildings-sample-r50-historic')
        .filter(pose=>pose.name==='aveiro-beira-mar-street' || pose.name==='lisboa-graca-street') : []),
      ...(round47 && !round49 ? sampleCameras('buildings-sample-r39').filter(pose=>pose.name==='olhao-resident-roofs') : []),
      ...(round48 && !round49 ? sampleCameras('polish-w340-r25').filter(pose=>pose.name==='olhao-street') : []),
      ...(round48 && !round49 ? sampleCameras('buildings-surface-r26').filter(pose=>pose.name==='lisboa-alfama-sao-miguel') : []),
    ] : round38 ? sampleCameras('buildings-dolly-r38').flatMap(camera =>
      dollySteps.map(distance=>({...camera,name:camera.name+'-'+distance+(compact38 ? '-compact' : ''),distance}))) : round37 ? [
      ...sampleCameras('buildings-sample-r37'),
      ...[...sampleCameras('buildings-sample-r36'),...sampleCameras('buildings-surface-r26')]
        .filter(pose=>graniteReferences.includes(pose.name)),
    ] : round36 ? ['buildings-sample-r36','buildings-surface-r26'].flatMap(sampleCameras) :
      round34 || round32 && !profile32 ? JSON.parse(readFileSync(new URL(round34 ? './r34/poses.json' : round33 ? './r33/poses.json' : './r32/poses.json',import.meta.url))) :
      round31 && process.argv.includes('--review')
      ? JSON.parse(readFileSync(new URL('./r31/poses.json',import.meta.url))) : close30 ? JSON.parse(readFileSync(new URL('./r30/close-poses.json',import.meta.url))) :
      region30 ? (await import('./round26-scene.mjs')).round26Cameras.filter(p=>[
        'porto-cais-ribeira','faro-cidade-velha','funchal-santa-maria',
      ].includes(p.name)).concat(JSON.parse(readFileSync(new URL('./r30/close-poses.json',import.meta.url))),
        JSON.parse(readFileSync(new URL('./r29/modern-poses.json',import.meta.url))).filter(p=>p.distance===50)) :
      modern29 || modern30 ? JSON.parse(readFileSync(new URL('./r29/modern-poses.json',import.meta.url))) :
      weatherPair ? JSON.parse(readFileSync(new URL('./r27/weather-poses.json',import.meta.url))) :
      round26 || round27 || materialRound ? (await import('./round26-scene.mjs')).round26Cameras :
      round25 ? JSON.parse(readFileSync(new URL('tools/qa/cameras/polish-w340-r25.json',root))) :
      round24 ? round24Cameras : round23 ? round23Cameras : round22Minho ? JSON.parse(readFileSync(new URL('tools/qa/cameras/polish-w340-r21.json',root))) :
      regional21 ? ['tools/qa/cameras/polish-w340-r21.json','test/buildings/r21/extra-cameras.json']
      .flatMap(file => JSON.parse(readFileSync(new URL(file,root)))).concat(granaryCamera) :
      inland20 || round22 ? JSON.parse(readFileSync(new URL('tools/qa/cameras/polish-w340-r20.json',root)))
        .concat(round22 ? [babeStairCamera] : []) :
      southern19 ? ['tools/qa/cameras/polish-w340-r19.json','test/buildings/r19/extra-cameras.json']
      .flatMap(file => JSON.parse(readFileSync(new URL(file,root)))) : null;
    projected.length=0;
    const dollyTiles=new Map();
    for (const index of indices) {
      if (regional21 && index===19) {
        const {code,e,n}=surveyPlaces.find(p=>p.name==='ponte-de-lima');
        const b=building({id:391,style:STYLE.MINHO_GRANITE,archetype:ARCH.PALACE,flags:0,
          name:'Solar das Casas',appearanceVariant:'minho-solar',tags:{historic:'manor'},
          levels:2,height:9,baseZ:20,groundZ:20,roofHeight:2.1,roofShape:ROOF.HIPPED,
          caop:{municipalityCode:code},ring:Float32Array.of(244,251,260,251,260,262,244,262)});
        const buildings=[b];
        for (let i=0;i<90;i++) {
          const x=22+(i%15)*29,y=50+Math.floor(i/15)*21;
          buildings.push({...b,id:i+1000,archetype:ARCH.HISTORIC_TOWNHOUSE,appearanceVariant:undefined,
            tags:undefined,name:'',caop:{municipalityCode:'0000'},seed:i*237083,
            ring:Float32Array.of(x,y,x+12,y,x+12,y+9,x,y+9)});
        }
        const tile={zone:0,x:0,y:0,level:0,size:512,originX:e-256,originY:n-256,buildings,
          terrain:{n:2,heights:Float32Array.of(20,20,20,20)},roads:[],areas:[]};
        const pose={name:'solar-panel-fixture',h:21.77,yaw:.14,pitch:.125};
        projected.push({pose,e:e+1.6,n:n-16,tiles:[tile],index});
        continue;
      }
      let camera, tile;
      if (polish) {
        camera = townCameras ? townCameras[index] : JSON.parse(readFileSync(new URL(metro || village
          ? `tools/qa/cameras/polish-w340-r${metro18 ? 18 : metro17 ? 17 : metro ? 16 : 15}.json` : islands ? 'tools/qa/cameras/polish-w340-r14.json' : large ? 'tools/qa/cameras/polish-w340-r13.json' : farms ? 'tools/qa/cameras/polish-w340-r12.json' : coast ? 'tools/qa/cameras/polish-w340-r11.json' : flight ? 'tools/qa/cameras/polish-w340-r10.json' : districts ? 'tools/qa/cameras/polish-w340-r9.json' : towns ? 'tools/qa/cameras/polish-w340-r8.json' : followup ? 'tools/qa/cameras/polish-w340-r5.json' : belts ? 'tools/qa/cameras/polish-w340-r7.json' : north ? 'tools/qa/cameras/polish-w340-r6.json' : regional ? 'tools/qa/cameras/polish-w340-r5.json' : fronts ? 'tools/qa/cameras/polish-w340-r4.json' : houses ? 'tools/qa/cameras/polish-w340-r3.json' : 'tools/qa/cameras/polish-w340-r2.json', root)))[index];
        const zone = zoneForLonLat(camera.lon, camera.lat);
        const [tx, ty] = tileOf(0, ...project(zone, camera.lon, camera.lat));
        tile = decodeTile(gunzipSync(readFileSync(new URL(`data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`, root))));
      } else if (utility) {
        camera = JSON.parse(readFileSync(new URL('tools/qa/cameras/polish-w348.json', root)))[index];
        const [tx,ty] = tileOf(0,...project(0,camera.lon,camera.lat));
        tile = decodeTile(gunzipSync(readFileSync(new URL(`data/tiles-v10/0/0/${tx}/${ty}.bin.gz`,root))));
      } else ({ camera, tile } = [...cameraTiles()][index]);
      const [originE,originN] = project(tile.zone, camera.lon, camera.lat);
      const ground = terrainSampler(tile)(originE - tile.originX, originN - tile.originY);
      const e = originE+(camera.distance ?? 0)*Math.sin(camera.yaw)*Number(round38);
      const n = originN-(camera.distance ?? 0)*Math.cos(camera.yaw)*Number(round38);
      let name=metro || sameTree && !pairedTownProfile ? camera.name : 'baixa-noon';
      if (raking30) name=name.replace('-weather','-raking-weather');
      if (streamed27) name += '-streamed';
      if (surfaceDetail) name += '-detail2';
      if (surfaceDusk) name += '-dusk';
      if (occupantsOnly) name += '-occupants';
      const pose = round26 || round27 || materialRound ? { ...camera,name,h:camera.h ?? ground+1.77,pitch:camera.pitch ?? .06,
        originE,originN,detail:compact38 ? 0 : surfaceDetail ? 2 : 1 } : { ...camera, name, h: camera.h ?? ground + camera.eye };
      const tileKey=liveRoofs ? `${tile.zone}/${e}/${n}` : `${tile.zone}/${tile.x}/${tile.y}`;
      let tiles = dollyTiles.get(tileKey) ?? [];
      if (liveRoofs && !dollyTiles.has(tileKey)) {
        tiles=liveRoofTiles(tile.zone,e,n,pose);
        dollyTiles.set(tileKey,tiles);
      }
      if (!tiles.length) {
        for (let x = tile.x-1; x <= tile.x+1; x++) for (let y = tile.y-1; y <= tile.y+1; y++) {
          const path = new URL(`data/tiles-v10/${tile.zone}/0/${x}/${y}.bin.gz`, root);
          if (existsSync(path)) tiles.push(decodeTile(gunzipSync(readFileSync(path))));
        }
        if (round38) dollyTiles.set(tileKey,tiles);
      }
      if (round38 && camera.distance !== undefined) {
        const support=tiles.find(other=>e>=other.originX && e<=other.originX+other.size &&
          n>=other.originY && n<=other.originY+other.size);
        assert.ok(support, `Missing terrain under dolly pose ${camera.name}`);
        pose.h=terrainSampler(support)(e-support.originX,n-support.originY)+(camera.eye ?? 1.77);
      }
      console.log(camera.name, pose.h, ...(roofscapeReview ? ['height above terrain', Number((pose.h-ground).toFixed(2))] : []));
      projected.push({ pose, e, n, tiles, index, ids: facadeAudit ? new Map() : undefined });
    }
  }
  if (bothLights30) projected.push(...projected.map(entry=>({
    ...entry,pose:{...entry.pose,name:entry.pose.name.replace('-weather','-raking-weather'),raking:true},
  })));
  if (roofDeckAudit) {
    const { FLAT_MINERAL_FIRST, FLAT_DECK_END } = await import('../../client/buildings/flat-roofs.js');
    const report = {};
    for (const {pose,e,n,tiles} of projected) {
      let mineralVertices = 0, visibleTiles = 0;
      for (const tile of tiles) {
        if (tile.proofNeighbour) continue;
        visibleTiles++;
        const buffers = await workerRoofBuffers(tile,tiles,builds.candidate,e,n,[],'audit');
        const finishes = buffers.find(mesh=>mesh.key==='bld.roof.flat')?.attrs?.aRoofFinish?.array;
        for (const code of finishes ?? [])
          mineralVertices += Number(code>=FLAT_MINERAL_FIRST && code<FLAT_DECK_END);
      }
      report[pose.name] = {visibleTiles,mineralVertices};
    }
    console.log(JSON.stringify(report));
    writeRound38Report('mineral-audit',report);
    break roofReadback;
  }
  for (const [tag, path] of inputs) {
    writeFileSync(join(path, 'paint-readback.txt'), '');
    const diagnostic=tag==='middle' ? mapCost29 ? 'map' : responseCost29 ? 'response' :
      lod30 ? 'lod' : early30 ? 'early-sample' : patina31 ? 'no-patina' : undefined : undefined;
    const layout = sharedLayout ?? prepareShaders(path,shaders[tag] ?? shaders.baseline,facadeAudit,diagnostic,
      filter30 && tag==='middle' ? anisotropy30 : undefined);
    if (sharedReview && tag==='candidate') {
      const candidatePrograms = mkdtempSync(join(directory,'program-check-'));
      assert.deepEqual(prepareShaders(candidatePrograms,shaders.candidate,facadeAudit,diagnostic),layout);
      for (const file of readdirSync(candidatePrograms)) {
        assert.ok(readFileSync(join(candidatePrograms,file)).equals(readFileSync(join(path,file))),
          `The shared readback requires identical ${file} fixtures`);
      }
    }
    if (shared) sharedLayout = layout;
    const dollyMeshes = new Map();
    const residentFrames = new Map();
    for (const { pose, e, n, tiles, ids } of projected) {
      if (streetSurfaceReview && tag==='candidate') {
        // The R56 comparison isolates shader and texture changes. The worker
        // buffer equality test covers current and frozen R55 geometry.
        for (const suffix of ['.triangles','.sun.bin','.season.bin','.camera.bin']) {
          const file=pose.name+suffix;
          linkSync(join(inputs.get('baseline'),file),join(path,file));
        }
        continue;
      }
      const build = night32 ? builds.baseline : profile31 || profile32 ? builds.middle :
        weatherPair || tag === 'geometry-only' ? builds.candidate : builds[tag] ?? builds.baseline;
      const location=round38 ? `${pose.originE}/${pose.originN}` : null;
      const equipment=residentFrames.get(location) ?? [];
      const meshes = dollyMeshes.get(location) ?? [];
      const captureFile = join(path, sceneName(tag,pose.name) + '.triangles');
      const disk = completeOpeningReview ? openSync(captureFile, 'w') : undefined;
      let diskDraws = 0;
      if (disk!==undefined) writeSync(disk,Buffer.alloc(4));
      function collect(tile, buffers) {
        const batches = buffers.map(mesh=>({tile,mesh}));
        if (disk===undefined) meshes.push(...batches);
        else {
          const packet = projectedMesh(batches,layout,pose,e,n);
          diskDraws += packet.readInt32LE();
          writeSync(disk,packet.subarray(4));
        }
      }
      try {
      if (!dollyMeshes.has(location)) for (const tile of tiles) {
        if (tile.proofNeighbour) continue;
        const ranges = [];
        const fittings = [];
        // Simulate reaching the second street pose on the tile cached at the first pose.
        const cachedAmorosa = facadeReview && pose.name==='odivelas-amorosa-down-street'
          ? project(0,-9.177909135,38.793542085) : null;
        const [anchorE,anchorN] = cachedAmorosa ?? (round38 ? [pose.originE,pose.originN] : [e,n]);
        const distance=Math.hypot(Math.max(tile.originX-anchorE,0,anchorE-tile.originX-tile.size),
          Math.max(tile.originY-anchorN,0,anchorN-tile.originY-tile.size));
        const promoted=!compact38 && (materialRound && !weatherPair || streamed27 && tag==='candidate') && distance<tile.size;
        const buffers = liveRoofs ? await workerRoofBuffers(tile,tiles,build,anchorE,anchorN,fittings,tag) :
          build(houses && !blocks ? styleRuralBuildings(tile) : tile, {
          onResidentRoof:round39 && tag==='candidate' ? (_building,plan,range)=>fittings.push({plan,range}) : undefined,
          onGeometry: facadeAudit ? (b,key,first,end) => {
            if (key==='bld.facade' && !b.userData?.synthetic && b.id) ranges.push({id:b.id,first,end});
          } : undefined,
          regionalRoofscapes:round22Minho ? round22Profile || tag==='candidate' :
            facadeAudit || round26 || round27 || materialRound || round23 || round22 || regional21 && tag==='candidate',
          inlandTowns:facadeAudit || round26 || round27 || materialRound || round23 || round22 || regional21 || inland20 && tag==='candidate',
          southernTowns:facadeAudit || round26 || round27 || materialRound || round23 || round22 || regional21 || inland20 || southern19 && tag==='candidate',
          metroApartments:sameTree || metro && tag==='candidate',
          residentRoofscape:round39 && tag==='candidate',
          villageHouses:sameTree || metro || village && tag==='candidate',
          islandPolish:village || islands && tag==='candidate',
          largeBuildings:islands || large && tag==='candidate',
          ruralPolish:islands || large || farms && tag==='candidate',
          coastPolish:islands || large || farms || coast && tag==='candidate',
          roofFlight:round34 || islands || large || farms || coast || flight && tag==='candidate',
          districtPolish:flight || districts && tag==='candidate',
          townCraft:districts || towns && tag==='candidate', belts:towns || belts && tag === 'candidate',
          northFabric:belts || north && tag === 'candidate', regionalFinish:north || regional && tag === 'candidate',
          periodFronts:regional || fronts && tag === 'candidate', houses:fronts || (houses && tag === 'candidate'),
          detail: promoted ? 2 : pose.detail ?? 1, level: 0,
          infillPlan: (round31 || round32) && !profile31 && !profile32 && !weatherPair ? undefined : north && !blocks && !round26 && !round27 && !materialRound ? undefined : [], quality: 'high',
          detailCenter: surfaceDetail || (round32 && !profile32 || round31 && tag==='candidate' && !profile31) && !weatherPair
            ? [anchorE-tile.originX,anchorN-tile.originY] : undefined,
          facadeRelief: round26 || promoted,
          streamedFacadeRelief: promoted,
          neighbours: tiles.filter(other => other !== tile && Math.abs(other.x - tile.x) <= 1 && Math.abs(other.y - tile.y) <= 1),
        });
        if (facadeAudit) facadeIds(buffers, ranges, ids);
        for (const {plan,range} of fittings) {
          const mesh=buffers.find(mesh=>mesh.key===range.key);
          const v=mesh.indices[range.first]*3;
          equipment.push({kind:plan.kind,x:tile.originX+mesh.positions[v],
            y:tile.originY-mesh.positions[v+2],h:mesh.positions[v+1]});
        }
        collect(tile,buffers);
      }
      if (towns && !(regional21 && pose.name==='solar-panel-fixture') && !dollyMeshes.has(location)) {
        const {streetScene}=await import('./town-scene.mjs');
        for(const tile of tiles) {
          if (tile.proofNeighbour) continue;
          tile.scene ??= streetScene(tile,round39 ? pose.originE : e,round39 ? pose.originN : n);
          collect(tile,tile.scene);
        }
      }
      if (round38 && !qualityTierReview) dollyMeshes.set(location,meshes);
      if (round39 && tag==='candidate') {
        residentFrames.set(location,equipment);
        equipmentFrames.set(pose.name,visibleResidentRoofs(equipment,pose,e,n));
      }
      const capture = disk===undefined ? projectedMesh(meshes, layout, pose, e, n) : undefined;
      if (disk===undefined) writeFileSync(captureFile,capture);
      else {
        const header = Buffer.alloc(4);
        header.writeInt32LE(diskDraws);
        writeSync(disk,header,0,header.length,0);
      }
      if (roofscapeReview) {
        if (!roofFrames.has(pose.name)) roofFrames.set(pose.name,{});
        roofFrames.get(pose.name)[tag] = submittedRoofBatches(captureFile,layout);
      }
      if (round38 && !round39 && !timingOnly30 && tag==='baseline' && !compact38)
        writeFileSync(join(path,maskName(pose.name)+'.triangles'),capture);
      if (round27 || materialRound || matchedMaterialsReview) {
        const zone=zoneForLonLat(pose.lon,pose.lat);
        const instant=localTimeToUtc(round44 ? (pose.date ?? '2026-06-14') : '2026-06-14',11,timeZoneFor(zone));
        const sun=solarPosition(pose.lat,pose.lon,instant), rad=Math.PI/180;
        const [northE,northN]=project(zone,pose.lon,pose.lat+.001);
        const azimuth=sun.azimuth*rad+Math.atan2(northE-(pose.originE ?? e),northN-(pose.originN ?? n));
        const elevation=sun.elevation*rad;
        const normal = (raking30 || pose.raking) && (pose.name.includes('alfama') ? [-.810367,.585923] :
          pose.name.includes('santa-catarina') ? [.957628,.288007] : null);
        // A matched 0.30 normal cosine isolates trowel relief with oblique
        // light. Other captures keep the ephemeris and camera unchanged.
        const direction=normal ? Float32Array.of(.30*normal[0]+.48*normal[1],
          Math.sqrt(1-.30**2-.48**2),.30*normal[1]-.48*normal[0]) :
          Float32Array.of(Math.sin(azimuth)*Math.cos(elevation),
            Math.sin(elevation),-Math.cos(azimuth)*Math.cos(elevation));
        writeFileSync(join(path,sceneName(tag,pose.name)+'.sun.bin'),Buffer.from(direction.buffer));
        if (round44) {
          const year=new Date(instant).getUTCFullYear(), first=Date.UTC(year,0,1);
          const season=process.argv.includes('--summer-facades') ? .47 : (instant-first)/(Date.UTC(year+1,0,1)-first);
          writeFileSync(join(path,sceneName(tag,pose.name)+'.season.bin'),Buffer.from(Float32Array.of(season).buffer));
        }
      if (materialRound || matchedMaterialsReview) {
          const angles=Float32Array.of(Math.sin(pose.yaw),Math.cos(pose.yaw),Math.sin(pose.pitch),Math.cos(pose.pitch));
          writeFileSync(join(path,sceneName(tag,pose.name)+'.camera.bin'),Buffer.from(angles.buffer));
        }
      }
      if (facadeAudit) writeFileSync(join(path, maskName(pose.name) + '.triangles'), capture);
      if (blocks && tag === 'candidate') {
        meshes.reverse();
        for (const {mesh} of meshes) {
          const order = mesh.indices.slice();
          for (let i=0; i<order.length; i+=3)
            mesh.indices.set(order.subarray(i,i+3),order.length-i-3);
        }
        writeFileSync(join(path,'reverse-'+pose.name+'.triangles'), projectedMesh(meshes,layout,pose,e,n));
      }
      } finally {
        if (disk!==undefined) closeSync(disk);
      }
    }
  }
  const pairedMeshes=new Map();
  if (profile29 || profile30 || profile31 || profile32) {
    for (const {pose} of projected) pairedMeshes.set(pose.name,addThreeVersionProfile(inputs,pose.name));
  } else if (profile28 || profile38) {
    for (const {pose} of projected) if ((!allWindowReview || profile38) &&
        (!profile38 || timingOnly30 || pose.distance===200 || round42)) {
      pairedMeshes.set(pose.name,addPairedProfile(inputs.get('baseline'),inputs.get('candidate'),pose.name));
    }
  } else if (!blocks && !towns || pairedTownProfile) addPairedProfile(inputs.get('baseline'), inputs.get('candidate'));
  const source = fileURLToPath(new URL('FacadeCapture.cs', import.meta.url));
  const invocations = (timingOnly30 ? [inputs.get('baseline')] : [...new Set(inputs.values())]).map(path =>
    `[FacadeCapture]::RunPixels(${quote(angle)}, ${quote(path)}, ${quote(path)}, ${cameraWidth}, ${cameraHeight})`);
  const pwsh = `$ErrorActionPreference = 'Stop'; Add-Type -Path ${quote(source)} -ReferencedAssemblies System.Drawing; ${invocations.join(';')}`;
  const log = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', pwsh], { encoding: 'utf8' });
  console.log(log);
  if (profile38) {
    let view, trial;
    const views = {};
    for (const line of log.split(/\r?\n/)) {
      const pose = line.match(/^Paired GPU frame (.+)-paired$/);
      if (pose) trial=view=views[pose[1]]={};
      if (round47 && line.startsWith('Paired GPU sample ')) {
        trial={};
        (view.trials ??= []).push(trial);
      }
      const gpu = line.match(/^GPU (baseline|candidate): (\d+) draws, (\d+) queries, p50 ([\d.]+) ms, p95 ([\d.]+) ms$/);
      if (gpu && trial) trial[gpu[1]] = {draws:+gpu[2], frames:+gpu[3], p50:+gpu[4], p95:+gpu[5]};
    }
    assert.equal(Object.keys(views).length,pairedMeshes.size);
    for (const [name,view] of Object.entries(views)) {
      if (view.trials) {
        assert.equal(view.trials.length,3);
        for (const trial of view.trials)
          trial.deltaP95=Number((trial.candidate.p95-trial.baseline.p95).toFixed(4));
        Object.assign(view,[...view.trials].sort((a,b)=>a.deltaP95-b.deltaP95)[1]);
      }
      if (allWindowReview) assert.equal(view.candidate.draws,view.baseline.draws);
      else if (windowReview || estateReview) assert.ok(view.candidate.draws<=view.baseline.draws);
      else if (!round39 || round42) assert.equal(view.baseline.draws,view.candidate.draws);
      view.deltaP95 = Number((view.candidate.p95-view.baseline.p95).toFixed(4));
      if (roofscapeReview) view.submittedRoofBatches = roofFrames.get(name);
    }
    writeRound38Report(compact38 ? 'gpu-compact' : 'gpu',views);
    if (qualityTierReview) {
      const limit = selectedQuality === 'ultra' ? 16.6 : 11;
      assert.ok(Object.values(views).every(view =>
        (view.trials ?? [view]).every(trial => trial.candidate.p95 < limit)),
        `${selectedQuality} frame p95 must stay below ${limit} ms`);
    }
  }
  if (profile28 || profile29 || profile30 || profile31 || profile32) {
    let view;
    const views=Object.fromEntries(Array.from(pairedMeshes,([name,meshSHA256])=>[name,{meshSHA256}]));
    const middle = profile32 ? round34 ? 'R33' : round33 ? 'R32' : 'R31' : profile31 ? patina31 ? 'R30WithoutPatina' : 'R30' : profile30 ? filter30 ? 'R30WithAnisotropy'+anisotropy30 : lod30 ? 'R30WithExplicitLod' :
      early30 ? 'R30WithEarlySample' : 'R29' : 'R28';
    for (const line of log.split(/\r?\n/)) {
      const pose=line.match(/^Paired GPU frame (.+)-paired$/);
      if (pose) view=views[pose[1]];
      const gpu=line.match(/^GPU (baseline|middle|candidate): (\d+) draws, (\d+) queries, p50 ([\d.]+) ms, p95 ([\d.]+) ms$/);
      if (gpu && view) {
        const [,,draws,frames,p50,p95]=gpu;
        const label=gpu[1]==='baseline' ? 'R27' : profile32 ? gpu[1]==='candidate' ? round34 ? 'R34' : round33 ? 'R33' : 'R32' : middle : profile31
          ? gpu[1]==='candidate' ? 'R31' : middle : profile30
          ? gpu[1]==='candidate' ? 'R30' : middle
          : profile29 && gpu[1]==='candidate' ? 'R29' : 'R28';
        view[label]={draws:+draws,frames:+frames,p50:+p50,p95:+p95};
      }
    }
    for (const view of Object.values(views)) assert.equal(view.R27?.draws,view[middle]?.draws);
    assert.ok(Object.values(views).every(view=>view.R27 && view[middle]),'ANGLE timestamp queries required');
    if (profile32) assert.ok(Object.values(views).every(view=>view[round34?'R34':round33?'R33':'R32']?.draws===view[middle].draws));
    if (profile31) assert.ok(Object.values(views).every(view=>view.R31?.draws===view.R27.draws));
    if (profile30) assert.ok(Object.values(views).every(view=>view.R30?.draws===view.R27.draws));
    if (profile29) assert.ok(Object.values(views).every(view=>view.R29?.draws===view.R27.draws));
    const adapter=log.split(/\r?\n/).find(line=>line.startsWith('ANGLE'));
    const profileDir=new URL(profile32 ? round34 ? './r34/' : round33 ? './r33/' : './r32/' : profile31 ? './r31/' : profile30 ? './r30/' : profile29 ? './r29/' : './r28/',import.meta.url);
    mkdirSync(profileDir,{recursive:true});
    if (diagnostic29) for (const view of Object.values(views)) {
      view[mapCost29 ? 'R29WithoutMaterialSample' : 'R29WithoutNormalRoughness']=view.R28;
      delete view.R28;
    }
    const file=patina31 ? 'gpu-patina-cost.json' : filter30 ? `gpu-anisotropy-${anisotropy30}.json` : nocturnal30 ? 'gpu-night.json' :
      lod30 ? 'gpu-lod.json' : early30 ? 'gpu-early-sample.json' :
      mapCost29 ? 'gpu-diagnostic.json' : responseCost29 ? 'gpu-response-diagnostic.json' : 'gpu-profile.json';
    writeFileSync(new URL(file,profileDir),
      JSON.stringify({adapter,width:cameraWidth,height:cameraHeight,views},null,2)+'\n');
  }
  if (blocks && process.argv.includes('--proof')) proof(read);
  if (towns && process.argv.includes('--proof')) {
    if (inland20) mkdirSync(new URL('./r20/',import.meta.url),{recursive:true});
    if (regional21) mkdirSync(new URL('./r21/',import.meta.url),{recursive:true});
    if (round22) mkdirSync(new URL('./r22/',import.meta.url),{recursive:true});
    if (round23) mkdirSync(new URL('./r23/',import.meta.url),{recursive:true});
    if (facadeAudit) mkdirSync(new URL(`./${auditDirectory}/`,import.meta.url),{recursive:true});
    if (round26) mkdirSync(new URL('./r26/',import.meta.url),{recursive:true});
    if (round27 || materialRound) mkdirSync(new URL(round36 ? `./${surfaceProofDirectory}/` : round32 ? './r32/' : round31 ? './r31/' : round30 ? './r30/' : round29 ? './r29/' : round28 ? './r28/' : './r27/',import.meta.url),{recursive:true});
    for (const {pose,index} of projected) {
      if (!round38 || round39 || [0,40,75,150,200,300].includes(pose.distance)) townProof(read,index,pose.name);
      const crop = metro18 ? metro18Crops.get(index) : metro17 && metro17Crops.get(index);
      if (crop) metroCrop(read,pose.name,crop);
      if (round26 && !surfaceDusk && !surfaceDetail && pose.name.startsWith('amadora-suburb'))
        metroCrop(read,pose.name,[pose.name+'-bays',32,24,1100,650],'r26');
      if (round32 && pose.crop) metroCrop(read,pose.name,[pose.name+'-panels',...pose.crop],round34?'r34':round33?'r33':'r32');
      if (weatherPair) metroCrop(read,pose.name,[pose.name+'-panels',790,350,980,740],round32 ? 'r32' : round31 ? 'r31' : round30 ? 'r30' : round29 ? 'r29' : round28 ? 'r28' : 'r27');
      if ((modern29 || modern30 || region30) && pose.distance===50)
        metroCrop(read,pose.name,[pose.name+'-panels',900,480,760,480],modern29 ? 'r29' : 'r30');
      if (metro18) for (const probe of facadeProbes.get(index) ?? []) assertFacadeProbe(read,pose.name,probe);
    }
  }
  if (modern29 || modern30 || region30) {
    const report=projected.filter(({pose})=>pose.distance).map(({pose})=>modernDistanceMeasures(read,pose));
    writeFileSync(new URL(modern30 || region30 ? './r30/modern.json' : './r29/modern.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
    console.log(report);
  }
  if (facadeAudit) for (const {pose, ids} of projected) {
    const variants = tags.map(tag => ({ tag:tag==='baseline' ? 'R' + (auditRound - 1) : tag==='candidate' ? 'R' + auditRound : tag,
      colour: read(tag,pose.name), mask: read(tag,maskName(pose.name)) }));
    const audit = { pose:pose.name, masterSha, ...auditVisibleFacades(variants,ids,round25) };
    if (process.argv.includes('--proof')) writeFileSync(new URL(`${auditDirectory}/${pose.name}.json`,import.meta.url),JSON.stringify(audit,null,2)+'\n');
    console.log(JSON.stringify({ audit:pose.name, denominator:audit.denominator, variants:audit.byVariant }));
  }
  const surfaceReport = {};
  // Interior patches on the lime coats, away from trim, openings and sills.
  const limePatches = new Map([
    ['monte-alentejano',[1480,770,120,152]],
    ['coimbra-alta',[1432,92,104,136]],
    ['curral-das-freiras-madeira',[1240,364,300,116]],
    ['sete-cidades-azores',[972,628,72,72]],
  ]);
  const patchLuma = (rgba, [left,top,width,height]) => {
    let sum=0,squares=0,count=0;
    for (let y=top; y<top+height; y++) for (let x=left; x<left+width; x++) {
      const i=pixel(x,y);
      if (rgba[i+3]!==32) continue;
      const value=luma(rgba,i);
      sum+=value;
      squares+=value**2;
      count++;
    }
    assert.ok(count>=width*height*.95,'Lime ROI must be a facade patch');
    return {mean:sum/count,sd:Math.sqrt(Math.max(0,squares/count-(sum/count)**2))};
  };
  const streetPatches = new Map([
    ['odivelas-facades-street', [['pinkRender',[250,402,80,57]],['pinkSill',[157,456,79,34]]]],
    ['setubal-bela-vista-estate-street', [['whiteRender',[959,333,63,38]],['whiteSill',[1009,198,62,38]]]],
    ['amadora-rua-macau-facades-street', [['courtyardRender',[300,417,17,29]],['windowFrame',[119,378,74,57]],
      ['floorSlab',[302,451,208,15]]]],
  ]);
  function streetPatch(rgba,[left,top,width,height]) {
    const histogram=new Uint32Array(256);
    let count=0,total=0,roughness=0,edges=0;
    for (let y=top;y<top+height;y++) for (let x=left;x<left+width;x++) {
      const i=pixel(x,y);
      if (rgba[i+3]!==32) continue;
      const value=luma(rgba,i);
      histogram[Math.round(value)]++;
      count++;
      total+=value;
      const right=i+4;
      if (x+1<left+width && rgba[right+3]===32) {
        roughness+=Math.abs(luma(rgba,right)-value);
        edges++;
      }
    }
    assert.ok(count>=width*height*.8,'Street material patch lost its facade');
    const quantile=q=>{
      let n=0;
      return histogram.findIndex(value=>(n+=value)>=q*count);
    };
    return {pixels:count,mean:total/count,range90:quantile(.95)-quantile(.05),edgeMean:roughness/edges};
  }
  for (const { pose: { name } } of timingOnly30 ? [] : projected) {
    const before = read('baseline', name);
    const withoutCap = parity || round39 ? before : read('no-cap', name);
    const rows = new Map(tags.map(tag => [tag, measures(read(tag, name), before, withoutCap, name)]));
    if (blocks) {
      const after = read('candidate',name);
      const reversed = read('candidate','reverse-'+name);
      const reverse = measures(reversed,after,after,name);
      let interior = 0;
      for (let i=0; i<after.length; i+=4) {
        if (Math.abs(luma(after,i)-luma(reversed,i)) <= 20) continue;
        // A shared edge can quantise to the same depth in the 24-bit target.
        // At a wall/slab seam the neighbouring pixels belong to different
        // draw groups. Any order-sensitive patch inside a group is suspect.
        const offsets = [4,-4,4*cameraWidth,-4*cameraWidth];
        if (!offsets.some(o => after[i+3] !== after[i+o+3])) {
          if (north && interior===0) console.log('Depth tie',name,(i/4)%cameraWidth,Math.floor(i/4/cameraWidth),after[i+3],luma(after,i),luma(reversed,i));
          interior++;
        }
      }
      const { strict,foreground,framePct,visiblePct } = rows.get('candidate');
      console.log(JSON.stringify({name,strict,foreground,framePct,visiblePct,
        orderChanged:reverse.changed,orderStrict:reverse.strict,interior}));
      assert.ok(visiblePct > (regional ? 4 : houses ? 10 : 15), name+' lost its mid-distance contrast');
      assert.equal(interior,0,name+' has interior depth ties');
      assert.ok(reverse.changed < 16, name+' has a draw-order dependent surface');
      continue;
    }
    for (const [tag, row] of rows) console.log(JSON.stringify({ camera: name, tag, ...row }));
    const original = rows.get('baseline'), candidate = rows.get('candidate');
    if (round36) {
      if (round39) {
        const revised=read('candidate',name);
        surfaceReport[name] = {...round38Readback(before,revised),...residentRoofReadback(before,revised),
          equipmentInFrustum:equipmentFrames.get(name),
          changed:candidate.changed, moreThan20:candidate.strict, framePercent:candidate.framePct,
          changedSurfaces:candidate.changedSurfaces};
        if (roofscapeReview) surfaceReport[name].submittedRoofBatches = roofFrames.get(name);
        if (streetSurfaceReview && roof720) for (const [label,rect] of streetPatches.get(name) ?? []) {
          (surfaceReport[name].surfacePatches ??= {})[label] = {
            rect,baseline:streetPatch(before,rect),candidate:streetPatch(revised,rect),
          };
        }
        const crop = allWindowReview && !qualityTierReview && roof720 && allWindowCrops.get(name);
        if (crop) {
          const [,left,top,width,height] = crop;
          let moreThan20 = 0;
          for (let y=top; y<top+height; y++) for (let x=left; x<left+width; x++) {
            const i = pixel(x,y);
            if (Math.abs(luma(revised,i)-luma(before,i)) > 20) moreThan20++;
          }
          surfaceReport[name].windowCrop = {left,top,width,height,moreThan20};
          if (process.argv.includes('--proof')) metroCrop(read,name,crop,surfaceProofDirectory);
        }
        if (round42 && !round47) {
          assert.equal(surfaceReport[name].roofChanged,0,`${name} must preserve roof pixels`);
          if (!round43) assert.ok(candidate.strict>0,`${name} must show the suburban finish`);
          if (!round43 && roof720 && name === 'odivelas-facades-street') {
            let samples=0, maximum=0;
            // Inside the existing ashlar plinth, clear of the window surround.
            for (let y=524;y<552;y++) for (let x=5;x<39;x++) {
              const i=pixel(x,y);
              assert.equal(before[i+3],32);
              assert.equal(revised[i+3],32);
              maximum=Math.max(maximum,Math.abs(luma(before,i)-luma(revised,i)));
              samples++;
            }
            assert.ok(maximum<=1,'Odivelas ashlar plinth changes by more than one luminance code');
            surfaceReport[name].ashlarPlinth={samples,maximum};
          }
        }
      } else if (round38) {
        assert.deepEqual(Object.keys(candidate.changedSurfaces).filter(surface=>surface!==(compact38 ? '33' : '32')),[]);
        surfaceReport[name] = {...round38Readback(before,read('candidate',name)),
          changed:candidate.changed, moreThan20:candidate.strict, framePercent:candidate.framePct};
      } else {
        assert.deepEqual(Object.keys(candidate.changedSurfaces).filter(surface=>surface!=='32'),[]);
        surfaceReport[name]={changed:candidate.changed, moreThan20:candidate.strict, framePercent:candidate.framePct};
      }
      if (!round39) {
        assert.equal(candidate.pitchedPixels,original.pitchedPixels);
        assert.equal(candidate.pitchedLumaSD,original.pitchedLumaSD);
      }
      if (round37 && limePatches.has(name)) {
        const patch=limePatches.get(name);
        const baseline=patchLuma(before,patch);
        const revised=patchLuma(read('candidate',name),patch);
        assert.ok(revised.sd<=baseline.sd+.05,`${name} lime patch should remain subdued`);
        surfaceReport[name].limePatch={patch,baseline,revised};
      }
    }
    if (round26 && name.startsWith('amadora-suburb') && !surfaceDusk) {
      const current = read('candidate',name);
      let total=0, over10=0, over20=0;
      for (let i=0; i<before.length; i+=4) if (before[i+3]===32 && current[i+3]===32) {
        total++;
        const difference = Math.abs(luma(current,i)-luma(before,i));
        if (difference>10) over10++;
        if (difference>20) over20++;
      }
      const evidence = { camera:name,total,over10,over20 };
      if (process.argv.includes('--proof'))
        writeFileSync(new URL(`r26/${name}.json`,import.meta.url),JSON.stringify(evidence,null,2)+'\n');
      console.log(JSON.stringify(evidence));
    }
    if (surfaceDusk || night32) {
      const originalFrame = read('baseline',name), currentFrame = read('candidate',name);
      let total = 0, live = 0, changed = 0;
      for (let i=0; i<originalFrame.length; i+=4) if ([32,48].includes(originalFrame[i+3])) {
        total++;
        if (originalFrame[i] > 4 || originalFrame[i+1] > 4) live++;
        if (originalFrame[i] !== currentFrame[i] || originalFrame[i+1] !== currentFrame[i+1] ||
            originalFrame[i+2] !== currentFrame[i+2] || originalFrame[i+3] !== currentFrame[i+3]) changed++;
      }
      assert.ok(live>0,`${name} must exercise emissive openings`);
      // Shop door and transom placement changed. Report their coverage
      // differences while retaining the existing visible evening emitters.
      if (!night32) assert.equal(changed,0,`${name} emission and glazing coverage`);
      let candidateLive=0;
      for (let i=0;i<currentFrame.length;i+=4) if ([32,48].includes(currentFrame[i+3]) &&
          (currentFrame[i]>4 || currentFrame[i+1]>4)) candidateLive++;
      const evidence={dusk:name,total,live,changed,candidateLive};
      if (night32) {
        assert.ok(candidateLive>=live*.9,`${name} evening emitters`);
        writeFileSync(new URL(round34 ? './r34/night.json' : round33 ? './r33/night.json' : './r32/night.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
      }
      console.log(JSON.stringify(evidence));
    }
    if (modern) continue;
    if (parity) {
      assert.equal(candidate.changed, 0, name);
      continue;
    }
    if (name === 'close-eave') {
      assert.ok(original.detailPixels > 20);
      assert.equal(candidate.changed, 0);
    }
    if (name === 'baixa-noon') {
      assert.equal(rows.get('no-boxes').changed, 0);
      assert.ok(candidate.dashRms < original.dashRms && candidate.creamExcess < original.creamExcess * .2);
      assert.ok(candidate.pitchedLumaSD > original.pitchedLumaSD);
    }
  }
  if (round38 && process.argv.includes('--proof')) {
    if (!compact38 && !round39) writeRound38Report('tracking',dollyTracking(projected,read,maskName));
    writeRound38Report(compact38 ? 'readback-compact' : 'readback',surfaceReport);
  } else if (round36 && process.argv.includes('--proof')) {
    const report=new URL(`./${surfaceProofDirectory}/readback.json`,import.meta.url);
    const previous=existsSync(report) ? JSON.parse(readFileSync(report)) : {};
    writeFileSync(report,JSON.stringify({...previous,...surfaceReport},null,2)+'\n');
  }
} finally {
  const target = realpathSync(directory);
  assert.equal(dirname(target), temp);
  assert.ok(basename(target).startsWith('w223-roofscape-'));
  rmSync(target, { recursive: true, force: true });
}
