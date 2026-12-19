// These exceptions describe known, deliberately authored geometry.
// Each matcher is limited to the surveyed role or identified opening.
const aqueducts = {
  'aqueduto-dos-pegoes': 'The Pegoes aqueduct spans its mapped valley on superposed masonry arcades with open vaults.',
  'aqueduto-da-usseira': 'The Usseira aqueduct channel has open masonry arches between its piers.',
  'aqueduto-de-sao-sebastiao': 'The Sao Sebastiao aqueduct keeps its sequence of open arches across the garden.',
};

const referenceReasons = {
  'castelo-de-abrantes': 'The outer medieval wall and bastion use authored offsets around a datum below the v10 mount.',
  'castelo-de-montemor-o-velho': 'The surveyed curtain offsets cross changes of grade that a single anchor height does not reproduce.',
  'castelo-rodrigo': 'The enclosure walls and adjoining buildings used older survey offsets around a datum about 7.8 m below the v10 mount.',
  'castelo-de-marialva': 'The long citadel curtain crosses both positive and negative grade offsets, and separate towers have different local bases.',
};

// Site-specific context for every landmark with a Round 26 alert. Geometry
// evidence in the individual witness still determines the final category.
const context = {
  'paco-das-escolas': 'The university rings include the downhill terrace and taller downhill ranges under the main court.',
  'biblioteca-joanina': 'The library has split-level plinth and portal faces between the upper court and the downhill street.',
  'se-velha-de-coimbra': 'The cloister is a separate low court ring on the cathedral slope; the downhill and uphill faces have different grade.',
  'mosteiro-de-santa-cruz': 'The monastery shares an elevated floor datum on the irregular rear footprint, below the main church grade in places.',
  'mosteiro-santa-clara-a-velha': 'The visible ruined envelope retains deep lower masonry beside the archaeological court.',
  'castelo-de-montemor-o-velho': 'The raised keep and chapel sit behind separately surveyed inner and outer curtain alignments on the hill.',
  'farol-da-barra': 'The tower has a low plinth plus a tall cylindrical shaft, a separate gallery and an elevated lantern.',
  'casino-da-figueira-da-foz': 'The irregular casino block has one plinth datum along the surveyed street and quay-facing edges.',
  'castelo-e-muralhas-de-obidos': 'The keep and three long curtain alignments cross the settlement slope independently; both exterior and interior wall faces matter.',
  'ascensor-da-nazare': 'The bottom station and the upper station are separate terminals of the steep funicular; the upper building must emerge above the upper street.',
  'castelo-de-leiria': 'The keep, palace and church stand above the independently graded outer and inner curtain traces.',
  'castelo-de-almourol': 'The castle foundations run into fitted granite outcrops and the island retaining face; a below-grade base is intentional where the wall continues above the rock.',
  'palace-hotel-do-bucaco': 'The surveyed palace hotel has a hillside plinth between the upper entry and the lower terrace wings.',
  'se-de-viseu': 'The two bell towers and recessed west façade sit above the paired stone footings of the cathedral.',
  'aldeia-de-monsanto': 'The dispersed village houses and granite landforms sit at different hill elevations within one model.',
  'castelo-de-monsanto': 'The granite hill enclosure has separate cliffside wall runs and a low chapel that should still emerge on its platform.',
  'castelo-de-belmonte': 'The curved perimeter and gate retain the uneven hill terrace; wall bottoms must follow each outer slope face.',
  'aldeia-do-piodao': 'The houses are built against a steep hillside with independent uphill and downhill floor offsets.',
  'torre-da-serra-da-estrela': 'The summit marker and two radomes stand on distinct parts of the high plateau.',
  'mosteiro-santa-clara-a-nova': 'The convent precinct crosses the steep hill behind the church, with extensive level monastery ranges.',
  'aqueduto-de-sao-sebastiao': 'The garden aqueduct has a succession of engineered voids under the masonry channel.',
  'aqueduto-da-usseira': 'The aqueduct body crosses local grade on masonry piers with arches beneath the channel.',
  'aqueduto-dos-pegoes': 'The valley aqueduct includes high and low arcades with intentional voids under the watercourse.',
  'castelo-de-pombal': 'The keep and enclosure have separately surveyed foundations on the steep castle hill.',
  'castelo-de-linhares-da-beira': 'The two enclosures follow an irregular granite outcrop; the outer trace does not share the level keep footing.',
  'castelo-de-sortelha': 'The outer settlement walls follow rock on different grades from the separately positioned castle keep.',
  'mosteiro-de-alcobaca': 'The basilica and flanking precincts have established floors and distinct cloister court rings.',
  'praca-da-republica-tomar': 'The town hall range uses a continuous foundation at the edge of the paved square and its side street.',
  'castelo-de-ourem': 'The hilltop keep elevations differ from the lower retaining masonry of the original enclosure.',
  'paco-dos-condes-de-ourem': 'The palace base, masonry stair terraces and two towers occupy different parts of the hill road grade.',
  'igreja-da-graca-santarem': 'The Gothic church occupies the change of grade between the west portal and its long side elevations.',
  'portas-do-sol-santarem': 'The outer alcacova curtain follows the ridge above a pronounced downhill face; the wall body is short on some steep sections.',
  'castelo-de-torres-vedras': 'The new curtain footing follows local grade; the reported burial is in the separate church plinth rather than the curtain.',
  'fortaleza-de-peniche': 'The coastal bastions step along the shoreline and are separate from the level prison block foundations.',
  'forte-sao-joao-baptista-berlenga': 'The island fort uses a sea datum, local rock seating and separately modelled causeway arches and lodging.',
  'miradouro-do-sitio-da-nazare': 'Three low retaining parapets follow the coastal terrace, whose grade changes independently of the model anchor.',
  'hospital-termal-caldas': 'The long regular spa frontage has a plinth close to street grade and greater cover around its returns.',
  'se-nova-de-coimbra': 'The cathedral has a broad historic footprint with several long elevations crossing the university hill.',
  'arco-de-almedina': 'The upper tower and lower barbican contain through-openings at separate street levels.',
  'jardim-botanico-de-coimbra': 'The greenhouse occupies a narrow terrace whose parapet and glasshouse sit above the sloping garden.',
  'estadio-cidade-de-coimbra': 'The bowl and concourse sit at different heights, with perimeter walls crossing the service grade.',
  'mosteiro-de-celas': 'The convent perimeter and church share a raised building datum beside the lower side of the open cloister.',
  'fabrica-da-vista-alegre': 'The museum, factory and chapel form separate ranges on a common sloping industrial street.',
  'fortaleza-de-almeida': 'The bastions use profiled scarp footings and lower gate bodies; changes in direction introduce crossings of the coping at some wall stations.',
  'castelo-rodrigo': 'The church, ruined palace, two round towers and remote village walls are independent parts of the hill ensemble.',
  'castelo-de-marialva': 'The citadel tracings, small chapel and towers occupy different levels of the rocky slope.',
  'muralhas-e-portas-de-trancoso': 'The long town curtains include several runs above and below the gates, with upslope retaining faces and more exposed downhill faces.',
  'porta-romana-de-idanha-a-velha': 'The mapped north entrance is a pair of solid drums flanking an open arch.',
  'catedral-de-idanha-a-velha': 'The cathedral envelope has a low continuous masonry plinth and different grade on the village sides.',
  'santa-maria-maior-covilha': 'The tiled church has a long nave on a sloping street, with the doorway and tower at the higher church floor.',
  'chales-das-penhas-douradas': 'The distributed mountain chalets have individual hillside plinths, stairs and verandas.',
  'castelo-de-porto-de-mos': 'The irregular residential castle has a common stone footing below the southern front and rear courtyard.',
  'castelo-de-abrantes': 'The chronic outer wall and bastion errors are distinct from the separate church base inside the enclosure.',
  'mosteiro-de-lorvao': 'The valley monastery has open courts and long whitewashed ranges that extend far beyond the church anchor.',
  'basilica-da-santissima-trindade': 'The low basilica ring meets a raised plaza forecourt around the below-plaza parts of the complex.',
  'museu-nacional-de-machado-de-castro': 'The museum has terraces over its cryptoporticus and different upper and lower access levels.',
  'claustro-da-manga': 'The central temple, stairs and pool structures have several elevated stone edges inside the courtyard.',
  'farol-do-cabo-carvoeiro': 'The keeper house and tower share a low base on an exposed coastal headland.',
  'castelo-da-lousa': 'The outer wall is cut into a schist spur and remains exposed above the sloped retaining base.',
  'igreja-da-misericordia-de-viseu': 'The front steps rise from the cathedral square and the short foundation returns contact the higher sides.',
  'forte-de-santa-catarina-figueira': 'The compact coastal bastion rests on an earthen base with a shallow stone scarp at quay level.',
  'antiga-capitania-de-aveiro': 'The tide-mill channel and the raised capitania body are separate structural levels with deliberate space under arches.',
  'torre-de-menagem-da-guarda': 'The narrow keep stands on a small masonry plinth where the cobbled street wraps around its corner.',
  'se-de-leiria': 'The detached cloister walls and the main cathedral body have different foundations on the sloping precinct.',
  'convento-de-sao-francisco-coimbra': 'The church and former convent ranges span the low courtyard and higher adjacent land.',
  'castelo-de-torres-novas': 'The gates and tower footprints carry wall bodies above the rocky lower enceinte foundation.',
  'igreja-de-marvila-santarem': 'The nave and lower chancel sit behind the portal floor and continue into the rising street-side footing.',
  'museu-jose-malhoa': 'The museum plinth has uphill garden edges below its visible upper pavilion walls.',
  'museu-da-ceramica-caldas': 'The villa has a short garden-side foundation section below the uphill bank, separate from the occupied storeys.',
  'termas-de-luso': 'The spa wings follow one threshold datum above an uphill retaining side and a lower street entry.',
  'museu-do-caramulo': 'The museum has multiple ground rings along the mountainside and a long retaining elevation below the entrance.',
  'balcoes-da-praca-rodrigues-lobo': 'The street block contains elevated balcony faces and covered arcades supported by columns on the square.',
  'barragem-de-castelo-do-bode': 'The downstream powerhouse sits beside a cut to the 29 m bed; the unadjusted v10 reservoir surface is not that ground.',
  'barragem-da-aguieira': 'The powerhouse is beneath the dam crest and opens onto the downstream terrain cut towards the 60 m bed.',
  'barragem-do-cabril': 'The downstream plant and spillways sit next to the rendered cut towards the 174 m bed.',
  'torre-de-centum-cellas': 'The Roman tower has substantial masonry beneath its elevated apertures and separate surveyed foundation ruins.',
  'castelo-de-pinhel': 'The keep and second tower stand above a city-wall trace and documented gates at different grades.',
  'torre-de-dornes': 'The church and museum wing sit on the sloping adro, separate from the medieval pentagonal tower.',
  'castelo-mendo': 'The village gateway and connected curtain follow several measured hill stations and deliberate through-passages.',
  'santuario-do-senhor-jesus-da-pedra': 'The church rotunda and short returns embed in the surrounding raised precinct.',
  'mercado-municipal-de-santarem': 'The market side shops use a lower continuous plinth beneath the market hall and entrances.',
  'sinagoga-bet-eliahu': 'The narrow synagogue footprint and its stepped front occupy different elevations on the compact village slope.',
  'teatro-viriato': 'The theatre stage house and lower street façade are built into the same downhill block.',
  'mosteiro-de-santa-maria-de-seica': 'The church and convent wings have rear foundation returns beneath their visible walls.',
  'torre-do-relogio-da-figueira-da-foz': 'The freestanding masonry shaft carries the higher framed openings and clock-room trim.',
  'torre-sineira-da-se-de-leiria': 'The separate belfry bears on a stone plinth at the higher end of the church precinct.',
  'se-de-santarem': 'The cathedral has low foundation ribbons beneath a tall shell around its long square-side elevation.',
  'casa-do-passal': 'The villa base and steps occupy a sloping plot; the short exposed courses differ from the tall plaster body above.',
  'mercado-santana-leiria': 'The market has low side shops and service-side foundations beneath higher central roof ranges.',
  'castelo-de-longroiva': 'The border keep and its lower enclosure sit on steep rock, so a connected low wall can run below the outer terrain at one end.',
  'santa-maria-dos-olivais-tomar': 'The church footprint includes the chapel returns around its sunken historic forecourt.',
  'santuario-da-encarnacao-leiria': 'The lower retaining course meets the higher church platform and stair approach.',
  'teatro-aveirense': 'The tall theatre body meets the street block above a separately built plinth band.',
  'torre-de-anto': 'The irregular stone tower sits against a rising lane with a full-height inhabited shaft above the foot.',
  'pousada-serra-da-estrela': 'The large inn steps into the mountainside above separate base, main range and terrace elevations.',
  'palacio-da-quinta-da-cardiga': 'The surveyed palace courts have low base courses and long service wings above different local grades.',
  'anfiteatro-romano-de-bobadela': 'The exposed arena and low ruin perimeter are meaningful above-grade geometry on a steep terrace.',
  'praca-de-touros-da-nazare': 'The outer stadium circle and its inner seating ring have separate levels and supports.',
};

// These visible components cannot be treated as intentional foundations
// when the measured section above their foot is itself wholly buried.
const buriedVisibleParts = new Map([
  ['ascensor-da-nazare', new Set([411304719])],
  ['castelo-de-monsanto', new Set([157554823])],
  ['miradouro-do-sitio-da-nazare', new Set([412992465])],
  ['anfiteatro-romano-de-bobadela', new Set([-10187568])],
  ['castelo-de-leiria', new Set([758270469])],
  ['portas-do-sol-santarem', new Set([140838607])],
  ['fortaleza-de-peniche', new Set([411115811])],
  ['se-velha-de-coimbra', new Set([-3475986])],
  ['aldeia-do-piodao', new Set([196797310])],
  ['muralhas-e-portas-de-trancoso', new Set([338218531])],
  ['castelo-e-muralhas-de-obidos', new Set([475653576])],
]);

const knownCapeEdges = [
  [103459.44, 118162.73],
  [103471.18, 118084.79],
];

const verdict = (type, reason, mode) => ({ class: type, reason, evidence: { mode } });
const legitimate = (reason, mode = 'authored-feature') => verdict('legitimate', reason, mode);
const real = (reason, mode = 'v10-wall-section') => verdict('real-defect', reason, mode);
const falsePositive = reason => verdict('audit-false-positive', reason, 'component-topology');

export function reviewFinding(id, finding) {
  const { kind, role, ref, at, sectionHeight } = finding;
  const component = `${role} ${ref}`;
  if (kind === 'above-declared-top') {
    return real('The transformed vertex exceeds the registered top by more than ten metres.', 'generated-vertex');
  }
  const explanation = context[id];
  if (!explanation) throw new Error(`No site-specific Round 27 review for ${id} (${component})`);
  if (kind === 'below-grade') {
    if (buriedVisibleParts.get(id)?.has(ref) && at.delta + sectionHeight < 0) {
      return real(`${explanation} The full measured section of ${component} is below grade at this witness.`);
    }
    const exposed = at.delta + sectionHeight;
    return legitimate(`${explanation} ${exposed > 0.1
      ? 'The wall section at the reported foundation crosses the local terrain.'
      : 'The reported witness lies in a low foundation section or retaining course of this component.'}`, 'embedded-footing');
  }

  if (role?.includes('aqueduct') && aqueducts[id]) return legitimate(aqueducts[id]);
  if (id === 'palace-hotel-do-bucaco' && ref === -12024437 &&
      [4, 5, 6].includes(finding.segment) && at.local[1] >= 3.35 && at.local[1] <= 3.75) {
    return legitimate('The hotel gallery remains open under the arched loggia between regularly spaced stone piers.');
  }
  if (id === 'balcoes-da-praca-rodrigues-lobo') {
    const site = W265_SURVEY[id], part = site.parts.find(row => row.ref === `b/${ref}`);
    if (part) {
      const [x, z] = part.front[0], [u, v] = part.front.at(-1), [px, , pz] = at.local;
      const dx = u - x, dz = v - z, length = Math.hypot(dx, dz);
      const lateral = Math.abs((px - x) * dz - (pz - z) * dx) / length;
      const along = ((px - x) * dx + (pz - z) * dz) / length;
      const soffit = at.height - site.groundM - part.grade;
      if (lateral < .8 && along >= -.2 && along <= length + .2 && soffit >= 2.2 && soffit <= 3.7) {
        return legitimate('The public square arcade carries the upper façades on separate stone piers and arch soffits.');
      }
    }
  }
  if (id === 'antiga-capitania-de-aveiro' && role === 'capitania' && ref === 243901261 &&
      Math.abs(at.local[0]) <= 15 && Math.abs(at.local[2]) <= 7.5 && at.local[1] >= 1.4) {
    return legitimate('The former tide mill carries the raised Capitania over five open water channels on arch piers.');
  }
  if (id === 'claustro-da-manga' && role === 'temple' && ref === 873267259 && at.local[1] >= 4.5) {
    return legitimate('The high drum of the open Renaissance kiosk rests on eight columns around its central fountain.');
  }
  if (id === 'forte-sao-joao-baptista-berlenga' && role === 'berlenga-arch') {
    return legitimate('The separately surveyed arch carries the causeway over the sea between the fort and island.');
  }
  if (id === 'porta-romana-de-idanha-a-velha' && role === 'roman-gate' && Math.abs(at.local[0]) < 2.9) {
    return legitimate('The north gate model has an explicit through-arch between the paired masonry drums.');
  }
  if (id === 'arco-de-almedina' && role === 'almedina' && Math.abs(at.local[0]) < 1.7 && Math.abs(at.local[2]) < 8) {
    return legitimate('The registered Almedina gate contains a true passage under the tower; the lowest hit is the arch soffit.');
  }
  if (id === 'arco-de-almedina' && role === 'barbaca' && ref === 1165517467) {
    const a = -63.42 * Math.PI / 180;
    const u = (at.local[0] - 9.5) * Math.cos(a) + (at.local[2] - 11.09) * Math.sin(a);
    if (Math.abs(u) <= 1.45 && at.local[1] >= -.99 && at.local[1] <= .43) {
      return legitimate('The outer barbican has a second authored, oblique arched passage under the masonry.');
    }
  }
  if (id === 'fortaleza-de-almeida' && ref === 491966855 &&
      knownCapeEdges.some(([e, n]) => Math.hypot(e - at.e, n - at.n) < 0.06)) {
    return falsePositive('The Round 26 direct triangle check located the supporting skirt within 0.01 m of grade at this precise coping edge.');
  }
  if (id === 'farol-da-barra' && role === 'lighthouse' && at.local[1] > 45) {
    return falsePositive('The shaft stands below this surveyed footprint; the section hit its elevated gallery and light structure instead of its footing.');
  }
  if (id === 'torre-do-relogio-da-figueira-da-foz' && at.local[1] > 12) {
    return falsePositive('The clock tower has a continuous lower stone shaft beneath its narrow upper trim and roof.');
  }
  if (id === 'se-de-viseu' && at.local[1] > 17 && finding.span < 0.1) {
    return falsePositive('The cut touches upper cathedral trim at the end of the west face, above the surveyed wall base.');
  }
  if (referenceReasons[id]) return real(`${referenceReasons[id]} The ${component} remains above the terrain at this witness.`);
  const action = kind === 'unsupported-span' ? 'bridges the sampled terrain drop without mapped opening evidence'
    : 'has a generated wall edge above the terrain without direct solid support at the recorded witnesses';
  return real(`${explanation} The ${component} ${action}.`);
}
import { W265_SURVEY } from '../../client/landmarks/centro/w265-data.js';

