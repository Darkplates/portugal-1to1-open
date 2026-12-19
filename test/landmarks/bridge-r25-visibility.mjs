import { bridgeForLandmark } from '../../client/landmarks/bridge-decks.js';

const id='ponte-marechal-carmona';
const materials={
  pavement:'landmark.bridgePavement',
  soffit:'landmark.weatheredLimestone',
  piers:'landmark.concrete',
  truss:'landmark.iron',
};
const dockProps=new Set(['prop.dock-cleat','prop.life-ring']);

/** Run a single capture after scene preparation, then restore every changed flag. */
export async function withCarmonaCaptureVariant(scene, variant, capture) {
  const root=scene.children.find(object=>object.visible && object.userData?.landmark===id);
  if (!root) throw new Error('The Carmona model must be mounted before the capture');
  const mask=bridgeForLandmark(id).attribute, undo=[];
  function change(object, key, value) {
    const previous=object[key];
    if(previous===value)return;
    undo.push(()=>{object[key]=previous;});
    object[key]=value;
  }
  // The bridge update controls visible. Layer masks survive that update and
  // exclude the meshes from the main and mirrored cameras for this capture.
  const hide=object=>change(object.layers,'mask',0);
  function isMasked(object) {
    return Boolean(object.geometry?.attributes?.[mask]);
  }
  try {
    if (Object.hasOwn(materials,variant)) {
      root.traverse(object=>{
        if(object.isMesh && object.material?.name===materials[variant]) hide(object);
      });
    } else if (variant==='model') {
      root.traverse(object=>{if(object.isMesh)hide(object);});
    } else if (variant==='lights') {
      for(const object of scene.children)
        if(object.name==='Bridge light heads' && object.position.x===root.position.x &&
            object.position.z===root.position.z)hide(object);
    } else if (variant==='restore-ground') {
      scene.traverse(object=>{if(isMasked(object))change(object,'visible',true);});
    } else if (variant==='ground-road') {
      for(const tile of scene.children) {
        if(!tile.children.some(isMasked))continue;
        tile.traverse(object=>{
          if(object.userData?.meshKey==='gnd.asphalt')hide(object);
        });
      }
    } else if (variant==='dock-props') {
      scene.traverse(object=>{
        if(dockProps.has(object.userData?.meshKey))hide(object);
      });
    } else throw new Error('Unknown Carmona capture variant: '+variant);
    return await capture();
  } finally {
    for(let i=undo.length-1;i>=0;i--)undo[i]();
  }
}
