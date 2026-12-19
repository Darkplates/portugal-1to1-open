// Ranked by recognisability within the new southern selection.
// Each record describes the model datum, the preferred viewing side (degrees
// clockwise from grid north), the working height and the exact survey parts.
const row = (id, name, seed, heading, heightM, parts, settings = {}) =>
  ({ id, name, zone: 0, seed, heading, heightM, parts, ...settings });

export const sites = [
  row('praia-da-marinha', 'Praia da Marinha', [37.08923, -8.41442], 156, 25, {
    main: 'a1249287159', headland: 'a1249287155', beach: 'a1249063477',
  }, { sea: true }),
  row('cais-palafitico-da-carrasqueira', 'Cais Palafítico da Carrasqueira', [38.41273, -8.75695], 315, 4.5, {
    main: 'p4104616848', boardwalkN: 'l284433013', branchN: 'l284433016',
    boardwalkW: 'l284433004', branchW: 'l284432987', branchS: 'l284433020', end: 'l1126645675',
    finger1: 'l284432984', finger2: 'l284432988', finger3: 'l284432992',
    hut1: 'b1126645665', hut2: 'b1126645666', hut3: 'b1126645668', hut4: 'b1126645670',
  }, { sea: true, replaceLines: true }),
  row('algar-seco', 'Algar Seco — A Boneca', [37.09281, -8.46552], 162, 13.5, {
    main: 'p2998610926', shore: 'p349355392', lookout: 'a482435436',
  }),
  row('palacio-de-estoi', 'Palácio de Estoi', [37.09667, -7.89541], 202, 17, {
    main: 'b-7522537', fountain: 'p14280736322',
  }),
  row('cemiterio-das-ancoras-do-barril', 'Cemitério das Âncoras do Barril', [37.08677, -7.66144], 147, 2.3, {
    main: 'a-8434229', station: 'p12121021750',
  }),
  row('aldeia-da-culatra', 'Aldeia e Cais da Culatra', [36.99479, -7.84144], 350, 9.7, {
    main: 'b237878527', sacristy: 'b266381604', ticket: 'b515785148', quay: 'a163510801',
    home1: 'b1119149322', home2: 'b1119149323', home3: 'b1119361951',
    home4: 'b1119361973', home5: 'b1119361974', home6: 'b1119361976',
  }),
  row('ruinas-romanas-de-milreu', 'Ruínas Romanas de Milreu', [37.09504, -7.90367], 266, 12, {
    main: 'b433023403', baths: 'b521588341', store: 'b519737118',
    residence: 'b519767631', peristyle: 'b-10625611', mausoleum: 'b519767633',
  }),
  row('castelo-de-montemor-o-novo', 'Castelo de Montemor-o-Novo — Torres', [38.64328, -8.21635], 37, 40, {
    main: 'b488730961', badHour: 'b488730963', angel: 'b977592345',
  }),
  row('aldeia-da-armona', 'Aldeia e Cais da Armona', [37.02309, -7.80618], 353, 5.8, {
    main: 'b519772353', quay: 'a109574566', landing: 'p5067663498',
    home1: 'b660000544', home2: 'b660000567', home3: 'b660000568',
    home4: 'b667762372', home5: 'b1451478031', home6: 'b1451478032',
  }),
  row('ruinas-romanas-de-troia', 'Ruínas Romanas de Tróia', [38.48614, -8.88478], 24, 6, {
    main: 'b676277192', vats: 'b676277190', columbarium: 'b284416898',
    house: 'b676277189', wall: 'b676277180',
  }),
  row('convento-da-conceicao-beja', 'Convento da Conceição — Beja', [38.01389, -7.86299], 347, 20, {
    main: 'b-22318773', garden: 'a557818441', statue: 'p5574684639',
  }),
  row('mina-de-sao-domingos', 'Mina de São Domingos — Central Elétrica', [37.67034, -7.49755], 312, 20, {
    main: 'b184063479', clock: 'b184063491', workshops: 'b184063508', ruin: 'b184063511',
  }),
];
