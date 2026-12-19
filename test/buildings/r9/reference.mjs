// Frozen Round 7 belt paint for paired captures on the same tile inputs.
import { beltGLSL } from '../../../client/buildings/suburban-belts.js';
const oldPaint = `  float stackSize = steppedBlock || seed<.46 ? 3.0 : 4.0;
  vec3 colourBand = seed<.27 ? vec3(.13,.317,.332) : seed<.52 ? vec3(.608,.22,.11) :
    seed<.75 ? vec3(.569,.354,.146) : vec3(.191,.265,.368);
  if (belt) {
    float slots = max(1.0,floor(wallWidth/max(vBldGrid.z,1.0)+.5));
    float spacing = wallWidth/slots;
    float seq = u/spacing;
    float shaft = bldLess(mod(seq,stackSize),1.0,footprint.x/spacing)*step(3.0,slots);
    float unitY = (v-groundH)/max(.3,vBldGrid.x);
    float floorPx = footprint.y/max(.3,vBldGrid.x);
    vec3 ivory = lightRender ? vec3(.937,.923,.872) : vec3(.843,.756,.601);
    if (lightRender) colourBand = mix(colourBand,vec3(.177,.214,.234),.78);
    float stripe = bldPeriodicLine(unitY-.049,.099,floorPx);
    vec3 body = mix(ivory,colourBand,.25*mod(floor(seq/stackSize),2.0));
    body = mix(body,colourBand,shaft);
    body = mix(body,mix(colourBand,ivory,.18),stripe*(1.0-shaft));
    body *= 1.0-.51*bldPeriodicLine(unitY+.097,.051,floorPx);
    float upperWall = bldLess(groundH-.12,v,footprint.y);
    paint = mix(vec3(.304,.297,.265),body,upperWall);
`;
export const beforePaint = beltGLSL.paint.replace(/  float stackSize[^]*?(?=    if \(retailEdge\))/,oldPaint);
