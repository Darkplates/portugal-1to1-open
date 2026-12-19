// [side, along net, pose]. The same seats are used for placement and rendering.
export const crews=[
  [[-1,-.28,0],[1,.29,1]],
  [[-1,-.49,2],[-1,.49,0],[1,.05,3]],
  [[-1,.16,4]],
];
export function menderOffset(yaw,[side,along]){
  return [-side*.714*Math.sin(yaw)+along*Math.cos(yaw),
    side*.714*Math.cos(yaw)+along*Math.sin(yaw)];
}
export function drySeat(water,x,y){
  if(!water?.level)return false;
  // Include a 20 cm margin for the seat footprint and grid spacing.
  for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
    if(i*i+j*j<=36 && Number.isFinite(water.level(x+i*.2,y+j*.2)))return false;
  }
  return true;
}

