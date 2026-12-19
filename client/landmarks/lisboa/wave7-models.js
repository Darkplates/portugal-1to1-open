import { cathedral } from './w342-parishes.js';
import { biester } from './w342-palatial.js';
import { hotel } from './w342-residences.js';
import { pimenta } from './w342-manors.js';
import { warehouse } from './w342-docks.js';
import { frigate } from './w342-frigate.js';
import { chalet, santaMaria } from './w342-retreats.js';
import { library, terminal } from './w342-public.js';
import { lathHouse } from './w342-estufa.js';
import { barra } from './w342-barra.js';

export const WAVE7_MODELS = {
  'fragata-dom-fernando-ii-e-gloria': [frigate, 'navy oxidized white wood'],
  'palacio-biester': [biester, 'lioz navy brick dark'],
  'chalet-da-condessa-d-edla': [chalet, 'yellow wood tile dark'],
  'estufa-fria-de-lisboa': [lathHouse, 'wood iron concrete dark', 310],
  'museu-do-oriente': [warehouse, 'concrete white dark oxidized', 285],
  'hotel-palacio-estoril': [hotel, 'white tile lioz dark', 345],
  'casa-de-santa-maria-cascais': [santaMaria, 'white tile lioz dark'],
  'se-de-setubal': [cathedral, 'sandstone white tile dark'],
  'biblioteca-nacional-de-portugal': [library, 'concrete lioz glass dark', 350],
  'forte-de-santo-antonio-da-barra': [barra, 'sandstone lioz white tile', 300],
  'gare-maritima-de-alcantara': [terminal, 'white glass concrete', 285],
  'palacio-pimenta': [pimenta, 'white lioz tile dark', 255],
};
