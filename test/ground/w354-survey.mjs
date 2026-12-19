// Preload on the main thread and on the PBF decoder workers. The runtime
// filter in pipeline/osm remains unchanged.
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
for (const tag of ['payment:via_verde','payment:cash','surface:colour']) TAG_KEYS.add(tag);
