/**
 * Everywhere Andy and Beth have scuba dived, for /diving/ and the numbers page.
 *
 * Read on 2027-01-01 out of every entry tagged 'diving', the travel log's dived
 * places (src/content/places/visited.json) and the captions on the map's photos.
 * Two rules:
 *   - A depth is here only if they recorded it: in an entry, or told by one of them
 *     (`told`). No site gets a guessed one; a site without `ft` shows as "not logged".
 *   - `quote` is word for word from the entry it names (dives.test.ts checks).
 *
 * To add a depth: put `ft` on the site (feet, the deepest they went there) and
 * the chart, the table and the figures follow. A place newly ticked "dived" in
 * the admin shows up by itself, with no story, until it is written up here and
 * its id is added to `log`.
 *
 * Andy, 2027-01-01: Roatán in December 2012 was a dive trip of its own, as well as
 * Utila, so it stays in the list though no entry tells it. Monterey is from him too.
 */

export interface DiveSite {
  name: string;
  /** The deepest they went there, in feet. Left out where they didn't record it. */
  ft?: number;
  /** The day of that dive, where there is one. Without it the chart shows no year. */
  on?: string;
  /** Who gave the depth and when, for one that is in no entry. */
  told?: string;
}

export interface DivePhoto {
  /** A photo already on the site, or the .mp4 of one of the map's videos. */
  src: string;
  alt: string;
  caption: string;
}

export interface DivePlace {
  id: string;
  name: string;
  /** ISO alpha-2. */
  country: string;
  /** When they dived there: 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD', oldest first. Empty where nobody wrote it down. */
  when: string[];
  /** The named sites, in the order they dived them. */
  sites: DiveSite[];
  /** Dives counted from the entries. Left out where no entry says. */
  dives?: number;
  /** What happened, from the entries. */
  note: string;
  quote?: { text: string; entry: string };
  /** What they wrote that they saw. */
  saw: string[];
  /** Water, visibility, gas: only what they wrote. */
  water?: string;
  /** trip/slug of each entry about it, oldest first. */
  entries: string[];
  photos: DivePhoto[];
  /** The ids in visited.json this covers. */
  log: string[];
}

const IG = '/photos/instagram';
const GALAPAGOS = 'ecuador-galapagos-bolivia-peru-macchu-picchu-2011';
const INDIA = 'nepal-tibet-india-golden-triangle-2015';
const KOMODO = 'seasiamikerachwedding2017';
const SILFRA = 'iceland-germany-austria-croatia-bosnia-2013/diving-between-tectonic-plates-in-35';

export const DIVES: DivePlace[] = [
  {
    id: 'great-blue-hole', name: 'Great Blue Hole', country: 'BZ', when: ['2008', '2012-07-06'],
    // 135 ft is the 2012 entry's figure. He didn't say which visit the 152 was, so it has no year.
    sites: [{ name: 'Great Blue Hole', ft: 152, told: 'Andy, 2027-01-01' }],
    dives: 3,
    note: 'Down through a cold layer, past huge stalactites and on through a cave, with stops at 60 and 15 ft on the way back up. The narcosis reached Beth just past 90 ft and Andy at 132. Two more dives followed the same day, either side of lunch at Half Moon Caye. Andy had already been there in 2008. The entry puts that day at 135 ft; the deepest dive here was 152.',
    quote: {
      text: "I grabbed Andy's hand which made me feel better but had to take it back so he could monitor his depth.",
      entry: 'guatemalabelize2012/narcing-out-at-135ft',
    },
    saw: ['a large shark circling', 'stalactites', 'barracuda', 'eels', 'barrel coral'],
    entries: ['guatemalabelize2012/narcing-out-at-135ft'],
    photos: [],
    log: ['great-blue-hole-bz'],
  },
  {
    id: 'maldives', name: 'Maldives', country: 'MV', when: ['2016-01-19', '2016-01-20', '2016-01-21'],
    sites: [
      { name: 'Undudhoo', ft: 105, on: '2016-01-19' },
      { name: 'Finolhass', ft: 82, on: '2016-01-19' },
    ],
    dives: 7,
    note: 'Three days of diving, with a drift, a swim-through and one night dive. On the night dive Beth’s light failed and so did her spare, so she stayed close to Andy. They passed their Nitrox test the day after the last dive.',
    quote: { text: 'The sites were fantastic! It was like diving in fish tanks.', entry: `${INDIA}/diving-in-fish-tank-120` },
    saw: [
      'Napoleon wrasse', 'octopus', 'nurse sharks', 'a turtle asleep in a cave', 'a huge sting ray', 'clownfish', 'lionfish',
      'mantis shrimp', 'nudibranch', 'red fire goby', 'bioluminescence',
    ],
    water: '85 °F, and 34% Nitrox on the first day',
    entries: [`${INDIA}/this-place-is-ridic-119`, `${INDIA}/diving-in-fish-tank-120`, `${INDIA}/big-ass-sting-ray-121`, `${INDIA}/snorkeling-like-boss-122`],
    photos: [
      { src: `${IG}/17844019384118246/1.jpg`, alt: 'Beth on the dive boat beside a tank and buoyancy vest', caption: 'First dives in the Maldives' },
    ],
    log: [],
  },
  {
    id: 'caye-caulker', name: 'Caye Caulker', country: 'BZ', when: ['2012-07-03'],
    sites: [{ name: 'Esmeralda', ft: 90, on: '2012-07-03' }],
    dives: 2,
    note: 'They were told 50 ft at most, and their own computers said 90. The second dive went through a dark, narrow 15 ft cave, with a tank knocking on the ceiling.',
    quote: { text: "We also saw a turtle that didn't care people were around.", entry: 'guatemalabelize2012/nurse-sharks-and-margaritas' },
    saw: ['nurse sharks', 'a turtle eating', 'huge groupers'],
    entries: ['guatemalabelize2012/nurse-sharks-and-margaritas'],
    photos: [],
    log: [],
  },
  {
    id: 'zanzibar', name: 'Zanzibar', country: 'TZ', when: ['2018-10-23'],
    sites: [{ name: 'Off Paje, inside the reef' }],
    dives: 2,
    note: 'Two windy dives near Paje, dressed as Superman and Wonder Woman. The waves tore the cleat off the boat between them.',
    quote: {
      text: 'These are obviously for kids but we made them fit our bodies, Superman and Wonder Woman!',
      entry: 'africa-and-egypt-2018/super-hero-scuba-and-playing-in-rain',
    },
    saw: ['lionfish', 'ghost pipefish', 'leaf fish', 'honeycomb eels', 'black clownfish'],
    water: 'poor visibility',
    entries: ['africa-and-egypt-2018/super-hero-scuba-and-playing-in-rain'],
    photos: [
      {
        src: '/photos/africa-and-egypt-2018/super-hero-scuba-and-playing-in-rain/01-super_heros.jpg',
        alt: 'Andy in a Superman dive suit and Beth in a Wonder Woman one, striking a pose by the beach',
        caption: 'Dressed for the dive',
      },
    ],
    log: [],
  },
  {
    id: 'komodo', name: 'Komodo', country: 'ID', when: ['2017-04-17', '2017-04-18'],
    sites: [{ name: 'Siaba Besar' }, { name: 'Manta Point' }],
    dives: 5,
    note: 'Out of Labuan Bajo, between Komodo and Flores. Three mantas at Manta Point, about 14 ft across by Beth’s guess, and one drift in a current rated three out of five.',
    quote: { text: 'It looks like a shadow from a boat above us. Nope, those are Mantas!!', entry: `${KOMODO}/manta-rays-and-other-amazing-things-in` },
    saw: ['manta rays', 'a family of three turtles', 'octopus', 'cuttlefish', 'sting rays', 'a large eel'],
    entries: [`${KOMODO}/manta-rays-and-other-amazing-things-in`, `${KOMODO}/more-spectacular-diving-adjusting-to`],
    photos: [
      { src: `/photos/${KOMODO}/manta-rays-and-other-amazing-things-in/01-3Mantas.jpg`, alt: 'Three manta rays gliding over a sandy reef', caption: 'Three mantas at Manta Point' },
      { src: `/photos/${KOMODO}/manta-rays-and-other-amazing-things-in/03-mantaUpClose.jpg`, alt: 'The spotted underside of a manta ray passing overhead', caption: 'One of them overhead' },
      { src: `/photos/${KOMODO}/manta-rays-and-other-amazing-things-in/02-BethAndyscuba.jpg`, alt: 'Andy and Beth side by side on the sand in scuba gear', caption: 'Andy and Beth on the sand' },
      { src: `${IG}/17864777296085630/1.jpg`, alt: 'Beth diving in open blue water, bubbles rising around her', caption: 'Beth in the blue' },
      { src: `${IG}/17866869925099096/1.mp4`, alt: 'Video: a drift dive', caption: 'Wild drift dive' },
      { src: `${IG}/17878109086063875/1.mp4`, alt: 'Video: a hawksbill sea turtle', caption: 'Hawksbill sea turtle' },
    ],
    log: [],
  },
  {
    id: 'san-andres', name: 'San Andrés', country: 'CO', when: ['2016-12-31'],
    sites: [{ name: 'The reef' }, { name: 'A wrecked cargo ship' }],
    dives: 2,
    note: 'New Year’s Eve: one dive on the reef, then one through a cargo ship so lately sunk that little had grown on it yet.',
    quote: {
      text: "I did swim down the manhole which was surprising because I don't like small spaces.",
      entry: 'patagoniapt2andcolumbia2017/scuba-and-new-years-san-andres-style',
    },
    saw: ['lionfish', 'crab', 'puffers', 'schools of fish'],
    entries: ['patagoniapt2andcolumbia2017/scuba-and-new-years-san-andres-style'],
    photos: [],
    log: [],
  },
  {
    id: 'playa-del-carmen', name: 'The cenotes, Playa del Carmen', country: 'MX', when: ['2016-07-26'],
    sites: [{ name: 'Eden cenote' }],
    note: 'Fresh water lying on salt, with a blurred layer where the two meet. Andy’s caption: “Mind was blown by these dives.”',
    saw: [],
    entries: [],
    photos: [
      { src: `${IG}/17850600460072160/1.jpg`, alt: 'Two divers in silhouette against blue light in a flooded cave', caption: 'The halocline, where fresh water meets salt' },
      { src: `${IG}/17858712979053869/1.jpg`, alt: 'A clear green pool ringed by jungle, with a wooden deck above it', caption: 'Eden cenote' },
    ],
    log: [],
  },
  {
    id: 'silfra', name: 'Silfra', country: 'IS', when: ['2013-08-30'],
    sites: [{ name: 'Silfra' }],
    dives: 2,
    note: 'The gap between two tectonic plates, twice, in dry suits and more than 26 lb of weight. The walk back to the truck in full gear was 500 yards.',
    quote: { text: "I have no idea how there can be so many colors when there's no plants or animals.", entry: SILFRA },
    saw: ['neon green algae'],
    water: '35 °F, and over 200 ft of visibility',
    entries: [SILFRA],
    photos: [
      { src: `/photos/${SILFRA}/03-P8303767.JPG`, alt: 'A diver far below in a deep blue cleft, a column of bubbles rising from them', caption: 'Down between the plates' },
      { src: `/photos/${SILFRA}/02-P8303743.JPG`, alt: 'Pale boulders falling away into clear blue water', caption: 'Silfra' },
      { src: `/photos/${SILFRA}/04-P8303785.JPG`, alt: 'Bright green algae over cracked rock just under the surface', caption: 'The neon green algae' },
      { src: `/photos/${SILFRA}/05-P8303797.JPG`, alt: 'Beth in a dry suit and hood in a car park, wincing at the cold', caption: 'Beth, and 35 °F water' },
    ],
    log: [],
  },
  {
    id: 'utila', name: 'Utila', country: 'HN', when: ['2012-12-19', '2012-12-20'],
    sites: [{ name: 'North side' }, { name: 'South end' }],
    dives: 5,
    note: 'Five dives in two days, one of them at night. Between the first two the captain heard a whale shark on the radio, and they went in after it with snorkels: one about 15 ft long, then another of 25 to 30.',
    quote: {
      text: "Once I'm in though all is well.",
      entry: 'centralamerica2012/night-diving-octopus-and-place-to-stay',
    },
    saw: ['two whale sharks, on snorkel', 'a giant moray eel', 'octopus', 'lobster', 'shrimp', 'batfish'],
    entries: ['centralamerica2012/whale-sharks', 'centralamerica2012/night-diving-octopus-and-place-to-stay'],
    photos: [],
    log: [],
  },
  {
    id: 'galapagos', name: 'Galápagos Islands', country: 'EC', when: ['2011-05-30', '2011-06-05'],
    sites: [
      { name: 'Itabaca Channel' }, { name: 'Bartolomé' }, { name: 'Landslide, Wolf Island' }, { name: 'Shark Bay, Wolf Island' },
      { name: 'The Cave, Wolf Island' }, { name: 'Elephant Rock' }, { name: 'Darwin Island' }, { name: "Cousin's Rock" },
    ],
    dives: 18,
    note: 'A week living on the Humboldt Explorer, up to four dives a day. At Darwin there were 100 hammerheads in one school. Beth passed 1,000 minutes under water at Bartolomé and finished on her 40th dive.',
    quote: {
      text: 'Just as I was thinking how uneventful this was, all of a sudden we were in a huge school of Hammerheads.',
      entry: `${GALAPAGOS}/swimming-in-school-of-hammerheads-6211`,
    },
    saw: [
      'hammerheads', 'Galápagos sharks', 'whitetip sharks', 'silky sharks', 'manta, golden, eagle and sting rays',
      'sea turtles', 'sea lions', 'dolphins', 'moray eels', 'garden eels', 'scorpionfish', 'a cloud of barracuda',
    ],
    water: 'about 20 ft of visibility at Wolf',
    entries: [
      `${GALAPAGOS}/galapagos-bound-53011`, `${GALAPAGOS}/i-going-to-be-dive-bum-forever`, `${GALAPAGOS}/i-officially-not-afraid-of-sharks`,
      `${GALAPAGOS}/swimming-in-school-of-hammerheads-6211`, `${GALAPAGOS}/diving-on-famous-darwin-island-6311`,
      `${GALAPAGOS}/frigate-birds-and-100-hammerheads-oh-my`, `${GALAPAGOS}/why-won-ground-stop-moving-6511`,
    ],
    photos: [],
    log: [],
  },
  {
    id: 'similan-islands', name: 'Similan Islands', country: 'TH', when: ['2008-01', '2011-04-02', '2011-04-03'],
    sites: [{ name: 'Similan Islands' }],
    dives: 7,
    note: 'Andy came first, in 2008, before they met. Together they did seven dives in two days off a live-aboard in 2011, one of them at night, with Beth’s backpack lost somewhere between the boats.',
    quote: { text: "I love night dives, I feel like I'm in outer space (whatever that might feel like).", entry: 'china-2011/and-then-there-was-one-backpack-4211' },
    saw: ['clownfish', 'a sea turtle'],
    entries: ['china-2011/and-then-there-was-one-backpack-4211', 'china-2011/the-russian-mafia-doesn-respect-sea'],
    photos: [
      { src: `${IG}/manual-sea-2008-similans-clownfish/1.jpg`, alt: 'Two orange clownfish among the arms of an anemone', caption: 'Clownfish in the Similans' },
    ],
    log: ['similan-islands-th'],
  },
  {
    id: 'koh-phi-phi', name: 'Koh Phi Phi', country: 'TH', when: ['2011-03-30'],
    sites: [{ name: 'An artificial reef' }, { name: 'The Tsunami Memorial' }],
    dives: 2,
    note: 'Beth’s first dives in warm water, and her first from a boat.',
    quote: {
      text: "Since I've only been diving in Monterey, it was hard for me to believe an ocean could be warm, especially only in a shortie.",
      entry: 'china-2011/puffer-fish-fire-ants',
    },
    saw: ['pufferfish', 'lionfish', 'blue-spotted porcupinefish', 'clownfish', 'scorpionfish'],
    water: 'little visibility at the memorial',
    entries: ['china-2011/puffer-fish-fire-ants'],
    photos: [
      { src: '/photos/china-2011/puffer-fish-fire-ants/01-P3290326.JPG', alt: 'Beth on a dive boat among the tanks, palms on the beach behind', caption: 'On the dive boat at Koh Phi Phi' },
    ],
    log: [],
  },
  {
    id: 'koh-tachai', name: 'Koh Tachai', country: 'TH', when: ['2008-01'],
    sites: [{ name: 'Koh Tachai' }],
    note: 'North of the Similans, on Andy’s 2008 trip, before they met.',
    saw: ['a decorated crab'],
    entries: [],
    photos: [
      { src: `${IG}/manual-sea-2008-koh-tachai-crab/1.jpg`, alt: 'A crab covered in red and white growth on pale sand', caption: 'Decorated crab at Koh Tachai' },
    ],
    log: ['koh-tachai-th'],
  },
  {
    id: 'taveuni', name: 'Taveuni', country: 'FJ', when: ['2006-08'],
    sites: [{ name: 'Taveuni' }],
    note: 'Andy’s trip, before they met. His caption: “Crystal clear water in Fiji.”',
    saw: [],
    entries: [],
    photos: [
      { src: `${IG}/manual-fiji-2006-dive/1.jpg`, alt: 'Divers in a blue opening framed by dark reef', caption: 'Crystal clear water in Fiji' },
    ],
    log: ['taveuni-fj'],
  },
  {
    id: 'ambergris-caye', name: 'Ambergris Caye', country: 'BZ', when: ['2006-03', '2008'],
    sites: [{ name: 'Off San Pedro' }],
    note: 'Two trips of Andy’s to the barrier reef off San Pedro, before they met.',
    saw: ['an eagle ray', 'a green turtle', 'a nurse shark'],
    entries: [],
    photos: [
      { src: `${IG}/manual-belize-2006-green-turtle/1.jpg`, alt: 'A green turtle swimming up from a mound of coral', caption: 'Green turtle off the coast of Belize' },
      { src: `${IG}/manual-belize-2006-nurse-shark/1.jpg`, alt: 'A nurse shark seen from above over sand and coral', caption: 'Nurse shark' },
      { src: `${IG}/manual-belize-2006-eagle-ray/1.jpg`, alt: 'An eagle ray gliding over a reef', caption: 'Eagle ray off the coast of Belize' },
    ],
    log: ['san-pedro-ambergris-caye-bz', 'san-pedro-ambergris-caye-bz-2'],
  },
  {
    id: 'monterey', name: 'Monterey', country: 'US', when: [],
    sites: [{ name: 'Monterey' }],
    note: 'They have both dived here. Until Koh Phi Phi in 2011 it was the only place Beth had.',
    quote: { text: 'Wish me luck tomorrow- first warm water scuba dive- it HAS to be better than Monterey right??!!', entry: 'china-2011/i-not-american' },
    saw: [],
    entries: ['china-2011/i-not-american'],
    photos: [],
    log: [],
  },
];
