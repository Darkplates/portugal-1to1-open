import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { TOWN_BAY_FINISH, TOWN_SASH_FINISH } from './appearance.js';

// The districts are the named historic polygons/radii already selected
// by shared/style-data, including the Rossio and civic extensions.
const districts = new Set(['Viseu','Vila Real','Chaves','Castelo Branco',
  'Beja','Elvas','Portalegre','Leiria']);
const plots = new Set([ARCH.GENERIC,ARCH.HISTORIC_TOWNHOUSE,ARCH.TERRACED_HOUSE,
  ARCH.DETACHED_HOUSE,ARCH.RURAL_HOUSE,ARCH.ART_DECO_APARTMENT]);

export function townFront(b,g) {
  const name=g.location?.centre.name.split(',')[0];
  const f=g.finish;
  if (!districts.has(name) || !plots.has(f.arch) || b.landmark || f.schist ||
      b.flags&(BF.LANDMARK|BF.PART|BF.OUTLINE_HAS_PARTS|BF.UNDERGROUND) ||
      f.variant || b.minHeight>.02 || b.levels<2 || b.levels>4 ||
      g.area<19 || g.area>540 || g.eave-g.ground<4.2 ||
      f.material===MAT.GLASS || f.material===MAT.METAL) return false;
  const tags=b.tags??{}, year=parseInt(tags.start_date,10);
  const era=decodeAppearanceCode(b.appearanceCode).appearanceEra??b.appearanceEra;
  if (Number.isFinite(year) ? year>=1950 : era==='1960-1990' || era==='1990+') return false;
  if (tags.building && !['yes','house','residential','terrace','detached','apartments','mixed_use'].includes(tags.building))
    return false;
  const tile=b.material===MAT.AZULEJO || /^(azulejos?|tiles?|ceramic_tiles)$/i.test(tags['building:material']);
  const granite=name==='Castelo Branco' || f.style===STYLE.BEIRA_GRANITE || f.style===STYLE.TRAS_OS_MONTES;
  if (tile) {
    f.material=MAT.AZULEJO;
    f.appearance[1]|=256;
  } else if (granite && !b.material && !f.explicitColor && name==='Castelo Branco') {
    // The shared data groups Castelo Branco with southern centres.
    f.material=MAT.GRANITE;
  }
  f.craft=granite ? 'granite' : f.style===STYLE.ALENTEJO_WHITE ? 'lime' : 'render';
  f.appearance[1]|=TOWN_SASH_FINISH|TOWN_BAY_FINISH;
  if (!f.explicitColor && !tile && f.material===MAT.PLASTER && f.craft==='render') {
    const colours=[[212,132,52],[228,183,116],[188,108,76],[137,183,170],[222,198,150]];
    [f.red,f.green,f.blue]=colours[f.rawSeed%colours.length];
  }
  return true;
}

// The period bit is shared with the existing ironwork and door masks.
// Only the newly admitted styles use this extra stone carving.
export const craftGLSL = {
  paint: `
  bool cutStone = periodFront && (style == ${STYLE.BEIRA_GRANITE} ||
    style == ${STYLE.TRAS_OS_MONTES} || (style == ${STYLE.ALENTEJO_WHITE} && masonry));
  bool ochreTown = periodFront && style == ${STYLE.CENTRO_LITORAL};
  bool limeTown = periodFront && style == ${STYLE.ALENTEJO_WHITE} && material == ${MAT.PLASTER};
  if (limeTown) stone=trim;
  if (cutStone || ochreTown) {
    stone = cutStone ? mix(vec3(.139,.134,.127),vec3(.317,.295,.258),seed) :
      vec3(.75,.678,.536);
    float course = bldLine(v-roofline+.198,.198,footprint.y);
    float beltLine = bldLine(v-groundH+.087,.103,footprint.y);
    float quoins = bldLess(edge,.34+.086*mod(floor(v/.41),2.0),footprint.x);
    vec3 blocks = stone*bldBrick(vBldMetres,vec2(.93,.41),footprint);
    paint = mix(paint,blocks,max(quoins,max(course,beltLine)));
    paint = mix(paint,stone*.57,bldLess(abovePavement,.82,pavementPx));
    paint *= 1.0-.54*bldLine(v-roofline+.452,.082,footprint.y);
    paint = mix(paint,vec3(.89,.82,.67),bldLine(v-roofline+.091,.042,footprint.y));
  }`,
  openings: `
  if ((cutStone || ochreTown) && !arcade) {
    vec2 gap=(abs(center)-halfSize)*baySize;
    float bevel=bldLine(max(gap.x,gap.y)-.154,.025,max(footprint.x,footprint.y));
    float joints=bldPeriodicLine(v/.49,.025,footprint.y/.49)*step(.0,gap.x);
    surroundStone=stone*(1.0+.51*bevel-.37*joints);
    float key=bldBox(vec2(center.x*width,(center.y-halfSize.y)*baySize.y-.187),
      vec2(.127,.151),footprint);
    paint=mix(paint,stone*1.67,key*clearance);
  }`,
};

