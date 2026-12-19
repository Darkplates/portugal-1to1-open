import { w234Sites } from './w234-sites.js';

const coastalIds = ['rochedos-da-praia-da-rocha', 'arribas-da-falesia-acoteias'];

// These repeat existing national fixture controls for independent verification.
// The primary feature comes first, since it alone controls the centroid.
export const surveySites = [
  { id: 'se-de-silves', region: 'sul', zone: 0, seed: [37.190024, -8.438552],
    radius: 140, method: 'centroid', refs: ['b/92741580'] },
  ...coastalIds.map(id => {
    const { seed, primary, parts } = w234Sites.find(site => site.id === id);
    const refs = [parts[primary], ...Object.entries(parts).filter(([role]) => role !== primary).map(([, ref]) => ref)];
    return { id, region: 'sul', zone: 0, seed, radius: 3500, method: 'centroid',
      refs: refs.map(ref => ref[0] + '/' + ref.slice(1)) };
  }),
];
