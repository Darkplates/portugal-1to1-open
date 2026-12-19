import { footingPanel, rebaseFooting } from './fort-footings.js';

// Keep the upper storeys level and seat the exterior base on the survey.
// Where a chord cannot follow the terrain, insert the measured breaks
// into the bottom panel only. Openings above it share the same frame.
export function facadePlinth(batch,axis,profile,base,lock) {
  const adjusted=rebaseFooting(axis,base,lock,profile);
  const face=batch.face(adjusted), w=axis.w/2;
  return {
    face,
    plinth(material,top) {
      if (!profile || profile.length===2) {
        face.rect(material,-w,w,base,top);
        return;
      }
      footingPanel(batch.face(axis),material,w,profile,
        adjusted.at(-w,top,0)[1],adjusted.at(w,top,0)[1]);
    },
  };
}
