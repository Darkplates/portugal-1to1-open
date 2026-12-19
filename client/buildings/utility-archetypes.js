import { ARCH, BF, ROOF } from '../../shared/enums.js';
import { portoPitchedRoof } from './roofs.js';
import { insideRoof } from './vernacular-details.js';

const sheds = new Set([ARCH.INDUSTRIAL_SHED, ARCH.AGRICULTURAL, ARCH.GARAGE_SHED]);
const uses = new Set([...sheds, ARCH.RETAIL_BOX, ARCH.SPORTS_HALL, ARCH.MARKET_HALL,
  ARCH.TRANSPORT, ARCH.SCHOOL, ARCH.HOSPITAL, ARCH.HOTEL]);

// Allow a conservative fraction of the mapped wall triangles for irregular
// gables. Count the cuts along the facade as well as the new roof triangles.
export function utilityBatch(mapped, opts, detail) {
  if (!detail || opts.quality === 'low' || opts.utilityDetails === false) return;
  const plans = [];
  let added = 0, allowance;
  return {
    pitch(b, ring, holes, triangles, shape, top, rise) {
      const hall = b.archetype === ARCH.SPORTS_HALL;
      if (!hall && b.archetype !== ARCH.INDUSTRIAL_SHED && b.archetype !== ARCH.AGRICULTURAL) return;
      if (holes.length || ring.length > 180 || b.flags & (BF.HISTORIC | BF.PART) || b.userData?.synthetic) return;
      if (hall && shape === ROOF.FLAT) {
        // A shallow single slope needs no extra wall cuts, even for an
        // isolated four-wall hall where the budget is just one triangle.
        rise = Math.min(1.6, b.height * .12);
        const result = portoPitchedRoof(ring, holes, triangles, ROOF.SKILLION, b.roofDirection, top-rise, rise);
        return result ? { result, rise } : undefined;
      }
      if (shape !== ROOF.GABLED || !(rise > 0)) return;
      allowance ??= mapped.reduce((sum, item) => sum + (item.ring?.length ?? 0), 0) * .14;
      if (allowance - added < 4) return;
      const result = portoPitchedRoof(ring, holes, triangles, shape, b.roofDirection, top - rise, rise);
      if (!result) return;
      const cost = result.faces.reduce((sum, face) => sum + face.length - 2, 0)
        - triangles.indices.length / 3 + 2 * (result.walls.length - ring.length);
      if (added + cost > allowance) return;
      added += cost;
      return { result, rise };
    },

    prepare(b, g) {
      const { ring, finish, area, ground, eave, centre, minho } = g;
      const arch = finish.arch;
      if (!uses.has(arch) || arch !== b.archetype || centre || minho || finish.porto || finish.town ||
          b.flags & (BF.HISTORIC | BF.PART) || area < 9 || eave - ground < 2.1) return;
      let width = 0, a, ux, uy;
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i+1) % ring.length];
        const dx = q[0]-p[0], dy = q[1]-p[1], length = Math.hypot(dx,dy);
        if (length <= width) continue;
        width = length;
        a = p;
        ux = dx/length;
        uy = dy/length;
      }
      if (width < 2.4) return;
      const x = a[0]+ux*width*.5, y = a[1]+uy*width*.5;
      const plan = { a, x, y, ux, uy, width, arch, g, b };
      if (width >= 5 && arch !== ARCH.GARAGE_SHED && eave-ground > 3 &&
          (!opts.detailCenter || Math.hypot(x-opts.detailCenter[0], y-opts.detailCenter[1]) <= 250)) plans.push(plan);
      return plan;
    },

    emit(meshes, group, face, box) {
      if (!plans.length || (!meshes.has('bld.detail') && meshes.size >= 4)) return;
      const base = [...meshes.values()].reduce((n,m) => n + m.indexCount/3, 0) - added;
      const existing = (meshes.get('bld.detail')?.indexCount ?? 0)/3;
      let remaining = Math.floor((base-existing) * (opts.quality === 'medium' ? .08 : .15)) - added - existing;
      plans.sort((a,b) => b.width-a.width || a.b.id-b.b.id);
      for (const p of plans) {
        if (remaining < 4) break;
        if (!p.visible) continue;
        const { g, b, x, y, ux, uy, width, arch } = p;
        const mesh = group('bld.detail'), start = mesh.count, first = mesh.indexCount;
        const loading = sheds.has(arch);
        const h = g.ground + Math.min((g.eave-g.ground)*.76, loading ? 4.5 : 3.45);
        const span = p.shelter ?? Math.min(width*.41, loading ? 2.6 : 5);
        const depth = p.shelter ? 3.35 : loading ? 1.65 : 2.1;
        const point = (s,d,z) => [x+ux*s+uy*d, y+uy*s-ux*d, z];
        // Folded sheet with a dark return and visible soffit at street level.
        const left = point(-span,depth,h), right = point(span,depth,h);
        face(mesh,[left,right,point(span,0,h),point(-span,0,h)],0xb6b9b6);
        face(mesh,[point(-span,depth,h-.18),point(span,depth,h-.18),right,left],0x384e58);
        if (remaining >= 6) face(mesh,[point(-span,0,h-.18),point(span,0,h-.18),
          point(span,depth,h-.18),point(-span,depth,h-.18)],0x717777);
        // Keep the glazed monitor below the parapet and away from courtyard edges.
        if (arch === ARCH.MARKET_HALL && remaining >= 16 && p.deck < g.top && !g.holes.length) {
          const cx = x-uy*6, cy = y+ux*6;
          if (insideRoof(g.ring,cx,cy,4.8)) box(mesh,cx,cy,p.deck,ux,uy,7,2.4,g.top-p.deck,0x8db5bb);
        }
        remaining -= (mesh.indexCount-first)/3;
        const anchor = Math.max(32768, Math.min(65535,36864+Math.round(h*8)));
        mesh.roofFinish.fill(anchor,start,mesh.count);
        for (let i=start;i<mesh.count;i++) {
          mesh.uvs[2*i] = x;
          mesh.uvs[2*i+1] = -y;
        }
        opts.onGeometry?.(b,mesh.key,first,mesh.indexCount);
      }
    },
  };
}

// Bits 4 and 5 are unused by MAT. Keep the low nibble intact.
export function utilityWall(plan, a, bias) {
  if (!plan) return 0;
  if (a[3] === undefined || a[3] === 0) {
    plan.front = !bias && a[0] === plan.a[0] && a[1] === plan.a[1];
    if (plan.front) plan.visible = true;
  }
  return plan.front ? 32 : 16;
}

// Ordinary roof weather words end at 33023. One degree of orientation
// precision is sufficient for the repeating roof sheets.
export function utilityRoof(p, mesh, start, deck) {
  if (!p || !mesh.roofFinish) return;
  p.deck = deck;
  const { arch, g, ux, uy } = p;
  let code = 0;
  if (sheds.has(arch) || arch === ARCH.SPORTS_HALL || arch === ARCH.RETAIL_BOX || arch === ARCH.MARKET_HALL) {
    const kind = arch === ARCH.RETAIL_BOX ? 2 : arch === ARCH.MARKET_HALL ? 3 :
      arch === ARCH.GARAGE_SHED || g.area < 80 ? 1 : 0;
    code = 34000 + kind*180 + (Math.round(Math.atan2(uy,ux)*180/Math.PI)+180)%180;
  } else if (arch === ARCH.HOSPITAL && !g.pitch && g.roofShape === ROOF.FLAT &&
      g.area > 900 && !g.holes.length) {
    const x = Math.round(g.ring.reduce((s,v)=>s+v[0],0)/g.ring.length/4);
    const y = Math.round(g.ring.reduce((s,v)=>s+v[1],0)/g.ring.length/4);
    if (x>=0 && y>=0 && x<128 && y<128 && insideRoof(g.ring,x*4,y*4,14)) code = 40000+x+128*y;
  }
  if (!code) return;
  for (let i=start;i<mesh.count;i++) {
    // Skip parapet returns, coping and stacks.
    if (mesh.normals[i*3+1] <= 0 || (!g.pitch && mesh.positions[i*3+1] !== Math.fround(deck))) continue;
    mesh.roofFinish[i] = code;
    // Share tile coordinates across all facets instead of flipping the
    // strip direction on opposite slopes. Flat roofs have no UV stream.
    if (g.pitch) {
      mesh.uvs[i*2] = mesh.positions[i*3];
      mesh.uvs[i*2+1] = mesh.positions[i*3+2];
    }
  }
}

// Metric masks share the facade's derivative footprint. In a perspective
// pass reciprocal fragment W gives positive view depth.
export const utilityFacadeGLSL = `
  // Family 3 selects the metric public and industrial frontage grid.
  int complexUse=int(vBldAppearance.z+.5)-3072;
  if (complexUse>=5 && complexUse<=11) {
    vec3 graphite=vec3(.076,.101,.117);
    vec3 accent=seed<.45 ? vec3(.039,.213,.252) : vec3(.382,.176,.071);
    float px=footprint.x, py=footprint.y;
    if (complexUse==11) {
      float line=bldLine(roofline-v-.095,.035,py);
      return BldSurface(mix(graphite,vec3(.95,.765,.293),line),vec3(.85,.66,.28)*uNight*line,0.);
    }
    bool front=material>=32;
    float x=u-wallWidth*.5;
    float y=abovePavement;
    float cap=min(roofline*.77,4.35);
    float pane=0.;
    vec3 body=paint;
    if (complexUse==10 || complexUse==8 || complexUse==9) {
      bool retail=complexUse==9;
      bool sport=complexUse==8;
      float spacing=wallWidth/max(1.,floor(wallWidth/(sport ? 5. : 7.8)));
      float bay=abs(mod(u,spacing)-spacing*.5);
      float rib=bldFineRepeat(u/.33,.119,px/.33);
      float pier=bldLess(spacing*.5-bay,.116,px);
      body=mix(paint,vec3(.624,.659,.669),.73)*(1.-.225*rib-.48*pier);
      float fascia=bldLine(roofline-v-1.04,.71,py);
      body=mix(body,accent,fascia);
      body=mix(body,graphite,bldLess(y,.65,py));
      float ribbon=bldLine(v-roofline*.664,min(1.05,roofline*.094),py);
      pane=ribbon*(1.-pier)*(sport?1.:.77);
      float door=bldBox(vec2(bay,y-cap*.5),vec2(min(spacing*.36,2.38),cap*.5),footprint);
      if (sport || retail && front) {
        float entry=bldBox(vec2(x,y-1.52),vec2(min(wallWidth*.43,sport?4.:11.),1.52),footprint);
        pane=max(pane,entry);
        body=mix(body,graphite,bldLine(y-3.18,.16,py));
      } else {
        float roll=bldPeriodicLine(y/.234,.08,py/.234);
        float surround=bldBox(vec2(bay,y-cap*.5),vec2(min(spacing*.36,2.38)+.18,cap*.5+.17),footprint);
        body=mix(body,graphite,surround);
        body=mix(body,vec3(.291,.342,.369)*(1.-.46*roll),door);
        pane=mix(pane,bldLine(y-1.72,.187,py),door);
      }
    } else {
      bool school=complexUse==6;
      bool clinic=complexUse==7;
      float spacing=school?3.76:clinic?3.23:3.1;
      float bay=abs(mod(u,spacing)-spacing*.5);
      float level=max(2.6,vBldGrid.x);
      float row=mod(v,level);
      float sill=bldLine(row-level*.258,.083,py);
      float fin=bldLine(row-level*.831,.113,py);
      float core=bldLess(abs(x),min(2.32,wallWidth*.16),px);
      body=mix(body,clinic?vec3(.865,.884,.851):vec3(.813,.731,.571),.63);
      body=mix(body,clinic?vec3(.104,.322,.389):accent,max(core,fin));
      body*=1.-.38*sill;
      pane=bldBox(vec2(bay,row-level*.533),vec2(spacing*.384,level*.24),footprint);
      if (school && y<min(3.1,level)) {
        // Shaded open gallery under the teaching wing.
        float archway=bldLess(bay,spacing*.437,px);
        body=mix(body,vec3(.12,.102,.083),archway);
        pane*=archway*.5;
      }
      if(front) pane=max(pane,bldBox(vec2(x,y-1.45),vec2(2.6,1.45),footprint));
      pane*=step(.33,edge)*step(0.,v);
    }
    pane*=1.-bldPeriodicLine(u/1.26,.032,px/1.26);
    vec3 glass=mix(vec3(.029,.066,.094),vec3(.168,.277,.315),seed);
    return BldSurface(mix(body,glass,pane)*bldNightAlbedo(uNight),
      vec3(1.,.79,.58)*uNight*pane*(complexUse==7?.185:.054),pane);
  }
  if (material >= 16) {
    bool front = material >= 32;
    float fade = 1.0-smoothstep(210.0,250.0,1.0/gl_FragCoord.w);
    float x = u-wallWidth*.5;
    float y = v;
    float px = footprint.x, py = footprint.y;
    bool shed = arch == ${ARCH.INDUSTRIAL_SHED} || arch == ${ARCH.AGRICULTURAL} || arch == ${ARCH.GARAGE_SHED};
    float cap = min(roofline*.76, shed ? 4.5 : 3.45);
    float opening = min(wallWidth*.38, shed ? 2.05 : 4.4);
    vec3 metal = vec3(.12,.17,.19);
    vec3 accent = mix(vec3(.045,.15,.23),vec3(.39,.115,.043),step(.52,seed));
    vec3 body = paint;
    float pane = 0.0;
    float post = bldFineRepeat(x/1.42,.022,px/1.42);
    float door = front ? bldBox(vec2(x,y-cap*.5),vec2(opening,cap*.5),footprint) : 0.0;
    if (shed || arch == ${ARCH.SPORTS_HALL}) {
      float rib = bldFineRepeat(u/.235,.12,px/.235);
      body *= .99-.21*rib;
      body = mix(body,vec3(.29,.28,.26),bldLess(y,.72,py));
      if (shed) {
        float seam = bldFineRepeat(y/.46,.042,py/.46);
        body = mix(body,mix(metal,paint,.45)*(.95-.55*seam),door);
        pane = door*bldLine(y-cap*.62,.16,py);
      } else {
        pane = max(door,bldLine(y-roofline*.79,roofline*.113,py));
        body = mix(body,vec3(.44,.55,.57),.22+.14*rib);
      }
      float pipe = bldLine(edge-.24,.075,px);
      body = mix(body,metal,max(pipe,bldLine(y-roofline+.14,.12,py)));
    } else if (arch == ${ARCH.RETAIL_BOX}) {
      float joints = max(bldFineRepeat(u/3.2,.007,px/3.2),bldFineRepeat(y/1.2,.013,py/1.2));
      body *= 1.0-.44*joints;
      body = mix(body,accent,bldLine(y-roofline+.85,.54,py));
      pane = door;
    } else if (arch == ${ARCH.MARKET_HALL} || arch == ${ARCH.TRANSPORT}) {
      float spacing = wallWidth/max(1.0,floor(wallWidth/4.0));
      float side = abs(fract(x/spacing+.5)-.5)*spacing;
      float radius = spacing*.38;
      pane = bldLess(length(vec2(side,max(0.0,y-roofline*.48))),radius,max(px,py))*step(0.0,y);
      if (arch == ${ARCH.TRANSPORT} && front && roofline > 5.0) {
        vec2 dial = vec2(x,y-roofline*.79);
        float d = length(dial), aa = max(px,py);
        float hands = max(bldBox(dial-vec2(0,.22),vec2(.035,.25),footprint),
                          bldBox(dial-vec2(.15,0),vec2(.18,.04),footprint));
        float bezel = bldLess(d,.77,aa);
        pane *= 1.0-bezel;
        body = mix(body,mix(metal,vec3(.86,.81,.65),bldLess(d,.66,aa)*(1.0-hands)),bezel);
      }
    } else {
      float floorH = max(2.5,vBldGrid.x);
      float rowY = mod(y,floorH);
      float band = bldLine(rowY-floorH*.55,floorH*.228,py);
      float core = bldLine(u-wallWidth*.22,1.45,px);
      body = mix(body,accent,core*.74);
      float fin = bldLine(rowY-floorH*.82,.115,py);
      body *= 1.0-.38*fin;
      pane = mix(band,bldLine(rowY-floorH*.5,.31,py),core);
      if (arch == ${ARCH.HOTEL}) {
        pane *= 1.0-bldFineRepeat(x/3.25,.18,px/3.25);
        body = mix(body,metal,bldLine(rowY-.85,.06,py));
      } else {
        pane *= 1.0-.52*bldFineRepeat(rowY/.33,.12,py/.33);
      }
      pane = max(door,pane*step(.4,edge)*step(0.0,y));
    }
    pane *= 1.0-post;
    vec3 glass = mix(vec3(.045,.092,.125),vec3(.19,.31,.36),clamp(y/roofline,0.0,1.0));
    body = mix(body,glass,pane);
    if (front) body *= 1.0-.36*bldBox(vec2(x,y-cap+.23),vec2(opening,.23),footprint);
    float lit = arch == ${ARCH.HOSPITAL} ? .16 : .055;
    return BldSurface(mix(paint,body,fade)*bldNightAlbedo(uNight),
      vec3(1.0,.73,.45)*lit*uNight*pane*fade,pane*fade);
  }
`;

export const utilityVertexGLSL = coords => `
  if (aRoofFinish >= 34000.0) {
    vec2 p = ${coords} * vec2(1.0,-1.0);
    if (aRoofFinish >= 40000.0) {
      float cell = aRoofFinish-40000.0;
      vBldRoofPatina = vec4(p-4.0*vec2(mod(cell,128.0),floor(cell/128.0)),0.0,4.0);
    } else {
      float index = aRoofFinish-34000.0;
      float angle = radians(mod(index,180.0));
      vec2 axis = vec2(cos(angle),sin(angle));
      vBldRoofPatina = vec4(dot(p,axis),dot(p,vec2(-axis.y,axis.x)),0.0,floor(index/180.0));
    }
  }
`;

export const utilityRoofGLSL = `
vec3 bldUtilityRoof(vec3 base, vec3 viewPos) {
  vec2 p = vBldRoofPatina.xy;
  vec2 px = fwidth(p);
  float aa = max(px.x,px.y);
  float fade = 1.0-smoothstep(210.0,250.0,length(viewPos));
  float kind = floor(vBldRoofPatina.w+.5);
  if (kind>=5.0) {
    if (kind==12.) {
      vec2 tile=p/.386;
      vec2 dd=px/.386;
      float joint=max(bldPeriodicLine(tile.x,.034,dd.x),bldPeriodicLine(tile.y,.034,dd.y));
      float edging=bldPeriodicLine(p.y/3.86,.015,px.y/3.86);
      float course=bldPeriodicLine(p.x/3.86,.015,px.x/3.86);
      float variation=fract(dot(floor(tile),vec2(.341,.713)));
      float resolved=1.-smoothstep(.24,.91,max(dd.x,dd.y));
      vec3 clay=vec3(.623,.371,.224)*(1.+.21*(variation-.5)*resolved);
      return mix(clay,vec3(.256,.166,.113),max(.72*joint,max(edging,course)));
    }
    if (kind==11.) {
      float seam=bldPeriodicLine(p.x/1.26,.028,px.x/1.26);
      return vec3(.78,.801,.787)*(1.-.37*seam);
    }
    bool panels=kind==8. || kind==10.;
    vec2 span=panels ? vec2(20.,10.) : vec2(17.,14.);
    vec2 cell=mod(p,span)-span*.5;
    vec2 slope=abs(cell)/span;
    float fall=max(slope.x,slope.y);
    float gutter=bldLine(fall-.482,.015,aa/14.);
    float drain=bldLess(length(cell),.356,aa);
    float joint=bldPeriodicLine(p.x/(panels?.48:1.16),.048,px.x/(panels?.48:1.16));
    float mottling=sin(p.x*.631+sin(p.y*.39))*sin(p.y*.314-p.x*.176);
    vec3 deck=mix(base,panels ? vec3(.48,.54,.57) : vec3(.567,.53,.463),.47);
    deck*=.765+.43*fall+.079*mottling-.39*gutter-.166*joint;
    deck=mix(deck,vec3(.08,.091,.087),drain);
    if(!panels) {
      // Break up the modular deck. Some catchments only show the drain,
      // others carry a pair of roof fans rather than a glazed strip.
      float slot=mod(dot(floor(p/span),vec2(3.,7.)),11.);
      if(slot<5.) return deck;
      if(slot<8.) {
        vec2 fan=cell-vec2(1.48,-1.89);
        float d=length(vec2(abs(fan.x)-1.04,fan.y));
        float grille=bldPeriodicLine(fan.y/.19,.141,px.y/.19);
        vec3 motor=mix(vec3(.747,.765,.753),vec3(.039,.065,.069)+.107*grille,
          bldLess(d,.789,aa));
        deck*=1.-.56*bldBox(fan-vec2(.52,-.54),vec2(2.42,1.31),px);
        return mix(deck,motor,bldBox(fan,vec2(2.25,1.15),px));
      }
    }
    float light=bldBox(cell-vec2(0.,2.67),panels ? vec2(7.5,.87) : vec2(3.08,.96),px);
    float frame=bldPeriodicLine(p.x/1.5,.037,px.x/1.5);
    float shade=bldBox(cell-vec2(.34,2.32),panels ? vec2(7.64,1.) : vec2(3.18,1.08),px);
    deck*=1.-.48*shade;
    return mix(deck,mix(vec3(.093,.226,.313),vec3(.774,.819,.826),frame),light);
  }
  if (kind == 4.0) {
    float d = length(p);
    float mark = max(bldLine(d-10.0,.34,aa),max(
      bldBox(vec2(abs(p.x)-2.15,p.y),vec2(.55,3.8),px),bldBox(p,vec2(2.1,.55),px)));
    return mix(base,mix(vec3(.07,.18,.15),vec3(.88),mark),fade*bldLess(d,11.0,aa));
  }
  float seam = bldFineRepeat(p.x/.48,.08,px.x/.48);
  vec3 roof = mix(base,vec3(.44,.46,.47),.28)*(1.0-.19*seam);
  if (kind == 2.0) {
    vec2 unit = mod(p+vec2(11,9),vec2(22,18))-vec2(11,9);
    float fan = bldLess(length(vec2(abs(unit.x)-.77,unit.y)),.57,aa);
    roof *= 1.0-.40*fade*bldBox(unit-vec2(.36,-.38),vec2(1.85,1.05),px);
    return mix(roof,mix(vec3(.63),vec3(.095),fan),fade*bldBox(unit,vec2(1.8,.95),px));
  }
  if (kind == 1.0) return roof;
  bool lantern = kind == 3.0;
  float strip = bldPeriodicLine(p.y/12.0,lantern ? .13 : .062,px.y/12.0,.5);
  float rail = bldFineRepeat(p.x/2.5,.025,px.x/2.5);
  float pane = strip*(1.0-rail)*(1.0-bldPeriodicLine(p.x/18.0,.09,px.x/18.0,.5));
  return mix(roof,vec3(.19,.33,.41)+.33*strip,pane);
}
`;
