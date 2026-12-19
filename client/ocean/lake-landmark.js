const LAKE_MATERIALS = new Set(['landmarks-ilhas.blueLake', 'landmarks-ilhas.greenLake']);

/** The streamed outlines own the surfaces at every LOD. Retain the bridge. */
export function hideLakeLandmark(mesh) {
  if (!mesh.userData?.terrainSurface || !LAKE_MATERIALS.has(mesh.material?.name)) return null;
  let landmark = mesh.parent;
  while (landmark && !landmark.userData?.landmark) landmark = landmark.parent;
  if (landmark?.userData.landmark !== 'lagoas-das-sete-cidades') return null;
  const visible = mesh.visible;
  mesh.visible = false;
  return () => { mesh.visible = visible; };
}
