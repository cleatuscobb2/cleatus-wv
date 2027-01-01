/**
 * The animals and plants in their photographs, for /fauna-and-flora/.
 *
 * Picked by hand on 2027-01-01 from every photograph then on the site. Andy asked
 * for each to have its real common name and its Latin one. Where his caption gave
 * them they are his. The rest were worked out from the photograph and the place the
 * same day, and say so (`byEye`), only as far as the photograph can settle it: a
 * genus or a family where the species can't be told, and no Latin where not even
 * that can. `said` is what he called it, where that is worth keeping.
 * Four of his captions name something else, and the photograph was believed instead:
 * the silverbird (he has a short-toed rock-thrush, which is grey-throated), the dwarf
 * mongooses (slender mongoose, which lives alone), the long-legged centipede (millipede)
 * and the Belize hawksbill (green turtle, whose shell has a smooth edge).
 *
 * `photo` must already be on the site: an Instagram photo (or the .mp4 of one of
 * its videos) or a photo in an entry. If that post or entry is ever taken down,
 * the picture leaves the gallery with it (src/lib/wildlife.ts).
 *
 * To add one: append it to its group. They show in this order.
 */

export const KINDS = {
  mammals: 'Mammals',
  birds: 'Birds',
  reptiles: 'Reptiles and frogs',
  insects: 'Creepy-crawlies',
  underwater: 'In the water',
  plants: 'Plants and fungi',
} as const;
export type Kind = keyof typeof KINDS;

export interface Sighting {
  kind: Kind;
  name: string;
  /** More than one, for more than one in the picture: 'Platalea alba, Egretta ardesiaca'. */
  latin?: string;
  /** Named from the photograph, not by Andy's caption. */
  byEye?: true;
  place: string;
  /** ISO alpha-2. */
  country: string;
  photo: string;
  /** What the picture shows, where the name alone doesn't say it. */
  alt?: string;
  /** His own few words for it, from a caption too short to count as a story. */
  said?: string;
}

export const WILDLIFE: Sighting[] = [
  // ---- mammals ----
  { kind: 'mammals', name: 'Mountain gorilla', latin: 'Gorilla beringei beringei', place: 'Bwindi, Uganda', country: 'UG', photo: '/photos/instagram/17872070125284577/1.jpg' },
  { kind: 'mammals', name: 'Young mountain gorilla', latin: 'Gorilla beringei beringei', byEye: true, place: 'Bwindi, Uganda', country: 'UG', photo: '/photos/africa-and-egypt-2018/gorillas-in-mist-101218/03-IMG_7187.JPG', alt: 'A young gorilla peering over a branch it is chewing on' },
  { kind: 'mammals', name: 'Bornean orangutan', latin: 'Pongo pygmaeus', place: 'Sabah, Borneo', country: 'MY', photo: '/photos/instagram/18034665119485653/1.jpg', alt: 'A mother orangutan with her baby' },
  { kind: 'mammals', name: 'Bornean orangutan and baby', latin: 'Pongo pygmaeus', byEye: true, place: 'Sandakan, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/seeing-all-there-is-on-the-kinabatangan-river/01-21d6e880-1e4b-4102-a1b7-e1d5db581022_Original.jpg', alt: 'An orangutan asleep on a deck, curled around her wide-awake baby' },
  { kind: 'mammals', name: 'Chimpanzee', latin: 'Pan troglodytes', place: 'Rubirizi, Uganda', country: 'UG', photo: '/photos/instagram/17976225505096332/1.jpg' },
  { kind: 'mammals', name: 'Young chimpanzees', latin: 'Pan troglodytes', byEye: true, place: 'Rubirizi, Uganda', country: 'UG', photo: '/photos/instagram/17974324615107067/1.jpg', alt: 'Two young chimpanzees high in a treetop' },
  { kind: 'mammals', name: 'Golden monkey', latin: 'Cercopithecus kandti', place: 'Volcanoes National Park, Rwanda', country: 'RW', photo: '/photos/instagram/17913573754243933/1.jpg' },
  { kind: 'mammals', name: 'Golden monkey, eating berries', latin: 'Cercopithecus kandti', byEye: true, place: 'Volcanoes National Park, Rwanda', country: 'RW', photo: '/photos/instagram/17883689356275260/1.jpg' },
  { kind: 'mammals', name: 'L’Hoest’s monkey', latin: 'Cercopithecus lhoesti', place: 'Bwindi, Uganda', country: 'UG', photo: '/photos/instagram/17958989077166179/1.jpg' },
  { kind: 'mammals', name: 'Vervet monkey', latin: 'Chlorocebus pygerythrus', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17958033781150495/1.jpg', alt: 'A vervet monkey in a tree with a baby clinging to her' },
  { kind: 'mammals', name: 'Proboscis monkey', latin: 'Nasalis larvatus', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17868227322127286/1.jpg', alt: 'A big-nosed male proboscis monkey in a tree' },
  { kind: 'mammals', name: 'Proboscis monkey and young', latin: 'Nasalis larvatus', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17957470049810390/1.jpg' },
  { kind: 'mammals', name: 'Pig-tailed macaque', latin: 'Macaca nemestrina', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17949912266831055/1.jpg', alt: 'A pig-tailed macaque with her baby' },
  { kind: 'mammals', name: 'Olive baboon', latin: 'Papio anubis', byEye: true, place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/africa-and-egypt-2018/best-animal-lover-day-ever-at-tarangire/07-IMG_4480.JPG', alt: 'A baboon facing the camera, mouth half open' },
  { kind: 'mammals', name: 'Long-tailed macaque', latin: 'Macaca fascicularis', byEye: true, place: 'Ubud, Bali', country: 'ID', photo: '/photos/instagram/manual-bali-2008-ubud-monkey/1.jpg', alt: 'A long-tailed macaque sitting on a branch, head tipped to one side' },
  { kind: 'mammals', name: 'Rhesus macaques', latin: 'Macaca mulatta', byEye: true, place: 'Jaipur, India', country: 'IN', photo: '/photos/nepal-tibet-india-golden-triangle-2015/pink-city-monkeys-19/04-blogger-image--1762095833.jpg', alt: 'A rhesus macaque nursing her baby on a ledge, another beside her' },
  { kind: 'mammals', name: 'Bonnet macaque with a mango', latin: 'Macaca radiata', byEye: true, place: 'Mysore, India', country: 'IN', photo: '/photos/india-sjsu-trip-2009/first-weekend-trip-to-mysore/03-monkeys.jpg', alt: 'A bonnet macaque on a wall eating a slice of mango, a baby holding on underneath' },
  { kind: 'mammals', name: 'Lion', latin: 'Panthera leo', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17953240906172086/1.jpg' },
  { kind: 'mammals', name: 'Lion, mid-yawn', latin: 'Panthera leo', byEye: true, place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17986884925008088/1.jpg', alt: 'A male lion yawning, all teeth' },
  { kind: 'mammals', name: 'Lion cub', latin: 'Panthera leo', byEye: true, place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17963759497143080/1.jpg', alt: 'A lion cub lying in dry grass, looking over its shoulder' },
  { kind: 'mammals', name: 'Lion with a gazelle', latin: 'Panthera leo', byEye: true, place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17988136849038525/1.jpg', alt: 'A lion lying on a branch with the gazelle it has caught' },
  { kind: 'mammals', name: 'Leopard', latin: 'Panthera pardus', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17969059705126768/1.jpg', alt: 'A leopard asleep in a tree' },
  { kind: 'mammals', name: 'Cheetah', latin: 'Acinonyx jubatus', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17981790271070189/1.jpg' },
  { kind: 'mammals', name: 'Cheetah brothers', latin: 'Acinonyx jubatus', byEye: true, place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17989247182010903/1.jpg' },
  { kind: 'mammals', name: 'Caracal', latin: 'Caracal caracal', byEye: true, place: 'Ngorongoro, Tanzania', country: 'TZ', photo: '/photos/instagram/17972339239104462/1.jpg' },
  { kind: 'mammals', name: 'Spotted hyena', latin: 'Crocuta crocuta', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17958419197156741/1.jpg' },
  { kind: 'mammals', name: 'Common dwarf mongoose family', latin: 'Helogale parvula', byEye: true, place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17971228267117155/1.jpg', alt: 'A family of mongooses on a red termite mound' },
  { kind: 'mammals', name: 'African bush elephant', latin: 'Loxodonta africana', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17902254700254357/1.jpg', alt: 'A young elephant close against its mother' },
  { kind: 'mammals', name: 'Baby African bush elephant', latin: 'Loxodonta africana', byEye: true, place: 'Nairobi, Kenya', country: 'KE', photo: '/photos/africa-and-egypt-2018/baby-elephants-and-our-lovely-new/05-Baby_Elephant.jpg', alt: 'A baby elephant, red with dust' },
  { kind: 'mammals', name: 'Black rhino', latin: 'Diceros bicornis', byEye: true, place: 'Ngorongoro, Tanzania', country: 'TZ', photo: '/photos/instagram/17925004684214247/1.jpg' },
  { kind: 'mammals', name: 'Maxwell, the blind black rhino', latin: 'Diceros bicornis', byEye: true, place: 'Nairobi, Kenya', country: 'KE', photo: '/photos/instagram/17982552550052199/1.jpg' },
  { kind: 'mammals', name: 'Greater one-horned rhinos', latin: 'Rhinoceros unicornis', byEye: true, place: 'Chitwan, Nepal', country: 'NP', photo: '/photos/nepal-tibet-india-golden-triangle-2015/rhinos-and-tick-in-my-eye-1220/02-blogger-image--993023616.jpg', alt: 'Two one-horned rhinos half hidden in tall grass' },
  { kind: 'mammals', name: 'Hippopotamus', latin: 'Hippopotamus amphibius', byEye: true, place: 'Ngorongoro, Tanzania', country: 'TZ', photo: '/photos/instagram/17909480221244350/1.jpg' },
  { kind: 'mammals', name: 'Cape buffalo', latin: 'Syncerus caffer', byEye: true, place: 'Lake Manyara, Tanzania', country: 'TZ', photo: '/photos/instagram/17987317492035767/1.jpg' },
  { kind: 'mammals', name: 'Masai giraffe', latin: 'Giraffa camelopardalis tippelskirchii', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17988910321004013/1.jpg' },
  { kind: 'mammals', name: 'Plains zebra', latin: 'Equus quagga', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17968954420123478/1.jpg' },
  { kind: 'mammals', name: 'Common warthog', latin: 'Phacochoerus africanus', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17896501471257411/1.jpg' },
  { kind: 'mammals', name: 'Water buffalo', latin: 'Bubalus bubalis', byEye: true, place: 'Sa Pa, Vietnam', country: 'VN', photo: '/photos/vietnam-here-we-ngo/among-the-hmong/03-screenshot-2026-12-28-at-2-31-05-pm.jpg', alt: 'A water buffalo blocking a narrow path in front of Andy' },
  { kind: 'mammals', name: 'Dromedary camel', latin: 'Camelus dromedarius', byEye: true, place: 'Jaisalmer, India', country: 'IN', photo: '/photos/instagram/17853591634017606/1.jpg' },
  { kind: 'mammals', name: 'Black rats', latin: 'Rattus rattus', byEye: true, place: 'Karni Mata Temple, India', country: 'IN', photo: '/photos/instagram/17843977393103765/1.jpg', alt: 'Rats crowded around a bowl of milk' },
  // ---- birds ----
  { kind: 'birds', name: 'Secretarybird', latin: 'Sagittarius serpentarius', place: 'Ngorongoro, Tanzania', country: 'TZ', photo: '/photos/instagram/17961236341130739/1.jpg' },
  { kind: 'birds', name: 'Grey crowned crane', latin: 'Balearica regulorum', place: 'Ngorongoro, Tanzania', country: 'TZ', photo: '/photos/instagram/17927184982200965/1.jpg' },
  { kind: 'birds', name: 'Saddle-billed stork', latin: 'Ephippiorhynchus senegalensis', place: 'Lake Manyara, Tanzania', country: 'TZ', photo: '/photos/instagram/17960014633132588/1.jpg' },
  { kind: 'birds', name: 'Lilac-breasted roller', latin: 'Coracias caudatus', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17986787830029050/1.jpg' },
  { kind: 'birds', name: 'Yellow-collared lovebirds', latin: 'Agapornis personatus', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17986687054052175/1.jpg' },
  { kind: 'birds', name: 'Rhinoceros hornbill', latin: 'Buceros rhinoceros', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/18064282381615828/1.jpg' },
  { kind: 'birds', name: 'Black-backed dwarf kingfisher', latin: 'Ceyx erithaca', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17880026208108109/1.jpg' },
  { kind: 'birds', name: 'Blue-eared kingfisher', latin: 'Alcedo meninting', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/18017130026267832/1.jpg' },
  { kind: 'birds', name: 'Malachite kingfisher', latin: 'Corythornis cristatus', place: 'Rubanda, Uganda', country: 'UG', photo: '/photos/instagram/17899004410257605/1.jpg' },
  { kind: 'birds', name: 'Pied kingfishers', latin: 'Ceryle rudis', place: 'Lake Bunyonyi, Uganda', country: 'UG', photo: '/photos/instagram/17964684607143057/1.jpg' },
  { kind: 'birds', name: 'Blue-throated bee-eater', latin: 'Merops viridis', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/18030229667229368/1.jpg' },
  { kind: 'birds', name: 'Blue-breasted bee-eater', latin: 'Merops variegatus', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17866579195287496/1.jpg' },
  { kind: 'birds', name: 'African paradise flycatcher', latin: 'Terpsiphone viridis', place: 'Bwindi, Uganda', country: 'UG', photo: '/photos/instagram/17991928024009556/1.jpg' },
  { kind: 'birds', name: 'Red-chested sunbird', latin: 'Cinnyris erythrocercus', place: 'Rubanda, Uganda', country: 'UG', photo: '/photos/instagram/17882623969276497/1.jpg' },
  { kind: 'birds', name: 'Copper sunbird', latin: 'Cinnyris cupreus', place: 'Queen Elizabeth National Park, Uganda', country: 'UG', photo: '/photos/instagram/17964450583142978/1.jpg', alt: 'A small sunbird among orange flowers' },
  { kind: 'birds', name: 'Greater green leafbird', latin: 'Chloropsis sonnerati', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/18064113115621026/1.jpg' },
  { kind: 'birds', name: 'White-crowned shama', latin: 'Copsychus stricklandii', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/18018956870451508/1.jpg' },
  { kind: 'birds', name: 'Superb starling', latin: 'Lamprotornis superbus', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17991128608011681/1.jpg' },
  { kind: 'birds', name: 'Silverbird', latin: 'Empidornis semipartitus', byEye: true, place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17860278649295178/1.jpg', alt: 'A grey-headed bird with an orange breast on a thorny branch' },
  { kind: 'birds', name: 'African hoopoe', latin: 'Upupa africana', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17973598138099042/1.jpg' },
  { kind: 'birds', name: 'Speckled mousebirds', latin: 'Colius striatus', place: 'Rubanda, Uganda', country: 'UG', photo: '/photos/instagram/17926969267222321/1.jpg' },
  { kind: 'birds', name: 'Double-toothed barbet', latin: 'Lybius bidentatus', place: 'Queen Elizabeth National Park, Uganda', country: 'UG', photo: '/photos/instagram/17960030290158425/1.jpg' },
  { kind: 'birds', name: 'Spotted-backed weaver', latin: 'Ploceus cucullatus', place: 'Queen Elizabeth National Park, Uganda', country: 'UG', photo: '/photos/instagram/17917419895225493/1.jpg' },
  { kind: 'birds', name: 'Pin-tailed whydah', latin: 'Vidua macroura', place: 'Kyotera, Uganda', country: 'UG', photo: '/photos/instagram/17990940154001954/1.jpg' },
  { kind: 'birds', name: 'African yellow white-eye', latin: 'Zosterops senegalensis', place: 'Kyotera, Uganda', country: 'UG', photo: '/photos/instagram/17965063519135078/1.jpg' },
  { kind: 'birds', name: 'African fish eagle', latin: 'Haliaeetus vocifer', place: 'Queen Elizabeth National Park, Uganda', country: 'UG', photo: '/photos/instagram/17959368565161131/1.jpg' },
  { kind: 'birds', name: 'Long-crested eagle', latin: 'Lophaetus occipitalis', place: 'Queen Elizabeth National Park, Uganda', country: 'UG', photo: '/photos/instagram/17900540179258221/1.jpg' },
  { kind: 'birds', name: 'Brown snake eagle', latin: 'Circaetus cinereus', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17966921683080083/1.jpg' },
  { kind: 'birds', name: 'Crested hawk-eagle', latin: 'Nisaetus cirrhatus', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17918747741969167/1.jpg' },
  { kind: 'birds', name: 'Crested serpent eagle', latin: 'Spilornis cheela', place: 'Gomantong Caves, Borneo', country: 'MY', photo: '/photos/instagram/18029646452195483/1.jpg' },
  { kind: 'birds', name: 'Bald eagles on their nest', latin: 'Haliaeetus leucocephalus', byEye: true, place: 'Long Beach, Vancouver Island', country: 'CA', photo: '/photos/instagram/17987803847216656/1.jpg', alt: 'Two bald eagles in a nest of sticks high in a tree' },
  { kind: 'birds', name: 'Bald eagle', latin: 'Haliaeetus leucocephalus', byEye: true, place: 'Bighorn River, Montana', country: 'US', photo: '/photos/instagram/17917796095154399/4.jpg' },
  { kind: 'birds', name: 'African milky eagle owl', latin: 'Bubo lacteus', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17960787826132913/1.jpg' },
  { kind: 'birds', name: 'Brown wood owl', latin: 'Strix leptogrammica', byEye: true, place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/danum-valley-the-land-of-untouched-nature-incl-leeches/08-20240904_191600_Original.jpg', alt: 'A brown wood owl on a branch, lit by a torch at night' },
  { kind: 'birds', name: 'African white-backed vultures', latin: 'Gyps africanus', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17982782839066849/1.jpg' },
  { kind: 'birds', name: 'Kori bustard', latin: 'Ardeotis kori', place: 'Serengeti, Tanzania', country: 'TZ', photo: '/photos/instagram/17968808518090550/1.jpg' },
  { kind: 'birds', name: 'Hadeda ibis', latin: 'Bostrychia hagedash', place: 'Rubanda, Uganda', country: 'UG', photo: '/photos/instagram/17975446021113915/1.jpg' },
  { kind: 'birds', name: 'African spoonbill and black heron', latin: 'Platalea alba, Egretta ardesiaca', place: 'Lake Manyara, Tanzania', country: 'TZ', photo: '/photos/instagram/17957189416152683/1.jpg' },
  { kind: 'birds', name: 'Great white pelican', latin: 'Pelecanus onocrotalus', place: 'Lake Manyara, Tanzania', country: 'TZ', photo: '/photos/instagram/17959022521147553/1.jpg' },
  { kind: 'birds', name: 'Lesser flamingos', latin: 'Phoeniconaias minor', byEye: true, place: 'Ngorongoro, Tanzania', country: 'TZ', photo: '/photos/africa-and-egypt-2018/black-rhino-in-ngorongoro-10818/02-IMG_6504.JPG', alt: 'A line of pale pink flamingos wading at the edge of a lake' },
  { kind: 'birds', name: 'Egyptian goose', latin: 'Alopochen aegyptiaca', place: 'Ngorongoro, Tanzania', country: 'TZ', photo: '/photos/instagram/17974154911127861/1.jpg' },
  { kind: 'birds', name: 'Young tiger heron', latin: 'Tigrisoma', byEye: true, place: 'Santa Marta, Colombia', country: 'CO', photo: '/photos/instagram/17883233680015761/1.jpg', alt: 'A brown-striped wading bird standing in a shallow river' },
  { kind: 'birds', name: 'Pacific reef heron', latin: 'Egretta sacra', byEye: true, place: 'Kota Kinabalu, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/kota-kinbalu-and-sandakan-our-entry-to-borneo/03-20240826_150041_Original.jpg', alt: 'A white reef heron on a rock by the sea' },
  { kind: 'birds', name: 'Wood duck', latin: 'Aix sponsa', place: 'Nanaimo, Vancouver Island', country: 'CA', photo: '/photos/instagram/17871091085993278/1.jpg' },
  { kind: 'birds', name: 'Sandhill cranes', latin: 'Antigone canadensis', byEye: true, place: 'North Platte, Nebraska', country: 'US', photo: '/photos/instagram/18307124899177972/1.jpg' },
  { kind: 'birds', name: 'Demoiselle cranes, by the thousand', latin: 'Grus virgo', byEye: true, place: 'Near Bikaner, India', country: 'IN', photo: '/photos/nepal-tibet-india-golden-triangle-2015/rats-real-rats-on-our-feet-115/01-blogger-image--1399222860.jpg', alt: 'A sky full of cranes over a desert pond' },
  { kind: 'birds', name: 'Australasian gannet colony', latin: 'Morus serrator', byEye: true, place: 'Muriwai, New Zealand', country: 'NZ', photo: '/photos/instagram/manual-nz-2026-muriwai/1.jpg', alt: 'Hundreds of gannets nesting on a cliff top above the sea' },
  { kind: 'birds', name: 'Tūī', latin: 'Prosthemadera novaeseelandiae', byEye: true, place: 'Auckland, New Zealand', country: 'NZ', photo: '/photos/instagram/manual-nz-2026-tui/1.jpg' },
  { kind: 'birds', name: 'Patagonian sierra finch and fledgling', latin: 'Phrygilus patagonicus', byEye: true, place: 'Villa Catedral, Argentina', country: 'AR', photo: '/photos/instagram/17846301301154101/1.mp4', alt: 'A bird feeding her fledgling' },
  { kind: 'birds', name: 'Baya weaver nests', latin: 'Ploceus philippinus', byEye: true, place: 'Jhunjhunu, India', country: 'IN', photo: '/photos/instagram/17853996565059506/1.jpg', alt: 'Two woven nests hanging from a thorn tree' },
  // ---- reptiles ----
  { kind: 'reptiles', name: 'Komodo dragon', latin: 'Varanus komodoensis', byEye: true, place: 'Rinca Island, Indonesia', country: 'ID', photo: '/photos/seasiamikerachwedding2017/more-spectacular-diving-adjusting-to/05-2017-04-18_13.53.59.jpg', alt: 'A Komodo dragon with its head up, under the trees' },
  { kind: 'reptiles', name: 'Komodo dragon, up close', latin: 'Varanus komodoensis', byEye: true, place: 'Rinca Island, Indonesia', country: 'ID', photo: '/photos/instagram/17854718533157743/1.mp4' },
  { kind: 'reptiles', name: 'Nile crocodile', latin: 'Crocodylus niloticus', place: 'Lake Edward, Uganda', country: 'UG', photo: '/photos/instagram/17963941828185087/1.jpg' },
  { kind: 'reptiles', name: 'Saltwater crocodile', latin: 'Crocodylus porosus', byEye: true, place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/seeing-all-there-is-on-the-kinabatangan-river/06-B72A3722_Original.jpg', alt: 'A crocodile resting its head on a muddy bank' },
  { kind: 'reptiles', name: 'Mugger crocodile', latin: 'Crocodylus palustris', byEye: true, place: 'Chitwan, Nepal', country: 'NP', photo: '/photos/nepal-tibet-india-golden-triangle-2015/rhinos-and-tick-in-my-eye-1220/01-blogger-image-516713366.jpg', alt: 'A crocodile at the edge of a river' },
  { kind: 'reptiles', name: 'Nile monitor lizard', latin: 'Varanus niloticus', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17987082541007839/1.jpg' },
  { kind: 'reptiles', name: 'Asian water monitor', latin: 'Varanus salvator', byEye: true, place: 'Sandakan, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/kinabatangan-river-first-jungle-journey/01-20240828_085606_Original.jpg', alt: 'The head and front legs of a monitor lizard, close up' },
  { kind: 'reptiles', name: 'Asian water monitors, fighting', latin: 'Varanus salvator', byEye: true, place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17942361296765209/1.mp4', alt: 'Video: two monitor lizards wrestling on a riverbank' },
  { kind: 'reptiles', name: 'Borneo anglehead lizard', latin: 'Gonocephalus borneensis', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17866547370196620/1.jpg' },
  { kind: 'reptiles', name: 'Green tree dragon', latin: 'Bronchocela cristatella', place: 'Gomantong Caves, Borneo', country: 'MY', photo: '/photos/instagram/17912036303989968/1.jpg', alt: 'A bright green lizard' },
  { kind: 'reptiles', name: 'Oriental garden lizard', latin: 'Calotes versicolor', byEye: true, place: 'Kota Kinabalu, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/kota-kinbalu-and-sandakan-our-entry-to-borneo/04-20240826_143239_Original.jpg', alt: 'A spiny-backed lizard climbing a rock' },
  { kind: 'reptiles', name: 'White-lipped frog', latin: 'Hylarana raniceps', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17931869765799102/1.jpg' },
  { kind: 'reptiles', name: 'African toad', latin: 'Sclerophrys', byEye: true, place: 'Bwindi, Uganda', country: 'UG', photo: '/photos/instagram/17879715247300409/1.jpg', alt: 'A mottled brown toad among fallen leaves' },
  { kind: 'reptiles', name: 'Young toad', latin: 'Rhinella', byEye: true, place: 'Santa Marta, Colombia', country: 'CO', photo: '/photos/instagram/17867002711056907/1.jpg', alt: 'A small speckled toad on gravel', said: 'Little dude' },
  // ---- insects ----
  { kind: 'insects', name: 'Joro spider', latin: 'Trichonephila clavata', place: 'Gapyeong, South Korea', country: 'KR', photo: '/photos/instagram/18106104088424679/1.jpg' },
  { kind: 'insects', name: 'Arrow-shaped orb weaver', latin: 'Micrathena sagittata', byEye: true, place: 'Nicoya Peninsula, Costa Rica', country: 'CR', photo: '/photos/instagram/manual-costa-rica-2025-spiders/1.jpg', alt: 'An orange spider with two long spikes, in its web' },
  { kind: 'insects', name: 'Golden silk orb weaver', latin: 'Trichonephila clavipes', byEye: true, place: 'Nicoya Peninsula, Costa Rica', country: 'CR', photo: '/photos/instagram/manual-costa-rica-2025-spiders/3.jpg', alt: 'A long-legged spider with a spotted body, in its web' },
  { kind: 'insects', name: 'Huntsman spider', latin: 'Sparassidae', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17843276976302042/1.jpg' },
  { kind: 'insects', name: 'Shield bug', latin: 'Cantao ocellatus', place: 'Sa Pa, Vietnam', country: 'VN', photo: '/photos/instagram/manual-sapa-2026-shield-bug/1.jpg', alt: 'A yellow shield bug with black spots' },
  { kind: 'insects', name: 'Giant spiny stick insect', latin: 'Haaniella', place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/instagram/17943002207761711/1.jpg' },
  { kind: 'insects', name: 'Leaf katydid', latin: 'Tettigoniidae', byEye: true, place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/danum-valley-the-land-of-untouched-nature-incl-leeches/03-IMG_2887_Original.jpg', alt: 'A green katydid shaped like a leaf, on a wooden table' },
  { kind: 'insects', name: 'Broad-handed carpenter bee', latin: 'Xylocopa latipes', place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/instagram/18275546521213194/1.jpg' },
  { kind: 'insects', name: 'Orchid bee, harvesting nectar', latin: 'Euglossa', byEye: true, place: 'San Andrés, Colombia', country: 'CO', photo: '/photos/instagram/17869014937017740/1.jpg', alt: 'A metallic green bee flying into a purple flower' },
  { kind: 'insects', name: 'Buff-tailed bumblebee', latin: 'Bombus terrestris', byEye: true, place: 'Los Lagos, Argentina', country: 'AR', photo: '/photos/instagram/17856094375083981/1.jpg', alt: 'A bumblebee on a purple thistle', said: 'Thistle critter' },
  { kind: 'insects', name: 'Giant honeybees', latin: 'Apis dorsata', byEye: true, place: 'Jaipur, India', country: 'IN', photo: '/photos/instagram/17852433820025676/1.jpg' },
  { kind: 'insects', name: 'Common blue morpho', latin: 'Morpho helenor', byEye: true, place: 'Santa Marta, Colombia', country: 'CO', photo: '/photos/instagram/17846250172147689/1.jpg', alt: 'A blue morpho with its wings closed: brown, with a row of eyespots', said: 'Wonderfully marked butterfly' },
  { kind: 'insects', name: 'Paper wasps', latin: 'Polistes', byEye: true, place: 'Santa Marta, Colombia', country: 'CO', photo: '/photos/instagram/17846211874158640/1.jpg', alt: 'Wasps crowded on a paper nest', said: 'Jungle wasps' },
  { kind: 'insects', name: 'Borneo tractor millipede', latin: 'Stenoniodes', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/17859303780182369/1.jpg' },
  { kind: 'insects', name: 'Rusty millipede', latin: 'Trigoniulus corallinus', place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/instagram/18033336634982532/1.mp4', alt: 'Video: a rust-red millipede on the forest floor' },
  { kind: 'insects', name: 'Yellow-banded millipede', latin: 'Rhinocricidae', byEye: true, place: 'Santa Marta, Colombia', country: 'CO', photo: '/photos/instagram/17859721894074021/1.jpg', said: 'Fantastic millipede' },
  { kind: 'insects', name: 'Long-legged centipede', latin: 'Thereuopoda longicornis', place: 'Kinabatangan, Borneo', country: 'MY', photo: '/photos/instagram/18038458421090486/1.jpg', alt: 'A many-legged creature with very long striped legs' },
  { kind: 'insects', name: 'Giant centipede', latin: 'Scolopendra', byEye: true, place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/danum-valley-the-land-of-untouched-nature-incl-leeches/07-20240904_191733_Original.jpg', alt: 'A large shiny centipede on wet wood' },
  { kind: 'insects', name: 'Asian forest scorpion', latin: 'Heterometrus', byEye: true, place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/danum-valley-the-land-of-untouched-nature-incl-leeches/10-20240904_185150_Original.jpg', alt: 'A black scorpion on a tree trunk at night' },
  { kind: 'insects', name: 'Tiger leech', latin: 'Haemadipsa picta', place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/instagram/18000826079491737/1.jpg' },
  // ---- underwater ----
  { kind: 'underwater', name: 'Reef manta ray', latin: 'Mobula alfredi', byEye: true, place: 'Manta Point, Komodo', country: 'ID', photo: '/photos/seasiamikerachwedding2017/manta-rays-and-other-amazing-things-in/03-mantaUpClose.jpg', alt: 'The spotted underside of a manta ray passing overhead' },
  { kind: 'underwater', name: 'Three reef manta rays', latin: 'Mobula alfredi', byEye: true, place: 'Manta Point, Komodo', country: 'ID', photo: '/photos/seasiamikerachwedding2017/manta-rays-and-other-amazing-things-in/01-3Mantas.jpg', alt: 'Three manta rays gliding over a sandy reef' },
  { kind: 'underwater', name: 'Orcas', latin: 'Orcinus orca', byEye: true, place: 'Reisafjorden, Norway', country: 'NO', photo: '/photos/instagram/17921095702355136/5.jpg', alt: 'Three orcas surfacing in front of a snowy shore' },
  { kind: 'underwater', name: 'Orcas and humpback whales', latin: 'Orcinus orca, Megaptera novaeangliae', byEye: true, place: 'Reisafjorden, Norway', country: 'NO', photo: '/photos/instagram/17863768252574641/1.mp4', alt: 'Video: whales at the surface in front of a snowy shore' },
  { kind: 'underwater', name: 'Nurse shark', latin: 'Ginglymostoma cirratum', byEye: true, place: 'Ambergris Caye, Belize', country: 'BZ', photo: '/photos/instagram/manual-belize-2006-nurse-shark/1.jpg', alt: 'A nurse shark seen from above over sand and coral' },
  { kind: 'underwater', name: 'Spotted eagle ray', latin: 'Aetobatus narinari', byEye: true, place: 'Ambergris Caye, Belize', country: 'BZ', photo: '/photos/instagram/manual-belize-2006-eagle-ray/1.jpg', alt: 'An eagle ray gliding over a reef' },
  { kind: 'underwater', name: 'Hawksbill sea turtle', latin: 'Eretmochelys imbricata', byEye: true, place: 'Ambergris Caye, Belize', country: 'BZ', photo: '/photos/instagram/manual-belize-2006-green-turtle/1.jpg', alt: 'A hawksbill turtle swimming up from a mound of coral' },
  { kind: 'underwater', name: 'Hawksbill sea turtle', latin: 'Eretmochelys imbricata', byEye: true, place: 'Labuan Bajo, Indonesia', country: 'ID', photo: '/photos/instagram/17878109086063875/1.mp4', alt: 'Video: a hawksbill sea turtle' },
  { kind: 'underwater', name: 'Ocellaris clownfish', latin: 'Amphiprion ocellaris', byEye: true, place: 'Similan Islands, Thailand', country: 'TH', photo: '/photos/instagram/manual-sea-2008-similans-clownfish/1.jpg', alt: 'Two orange clownfish among the arms of an anemone' },
  { kind: 'underwater', name: 'Maroon clownfish in an anemone', latin: 'Amphiprion biaculeatus', byEye: true, place: 'Labuan Bajo, Indonesia', country: 'ID', photo: '/photos/instagram/17869066201073438/1.jpg', alt: 'A red and white clownfish in a wide green anemone' },
  { kind: 'underwater', name: 'Soft coral', latin: 'Nephtheidae', byEye: true, place: 'Labuan Bajo, Indonesia', country: 'ID', photo: '/photos/instagram/17878826158023950/1.jpg', alt: 'Orange and red soft coral on a reef' },
  { kind: 'underwater', name: 'Spider decorator crab', latin: 'Camposcia retusa', byEye: true, place: 'Koh Tachai, Thailand', country: 'TH', photo: '/photos/instagram/manual-sea-2008-koh-tachai-crab/1.jpg', alt: 'A crab covered in red and white growth on pale sand' },
  { kind: 'underwater', name: 'Root-mouthed jellyfish', latin: 'Rhizostomeae', byEye: true, place: 'Amed, Bali', country: 'ID', photo: '/photos/instagram/manual-bali-2008-amed-jellyfish/1.jpg', alt: 'A large spotted jellyfish close up' },
  { kind: 'underwater', name: 'Land hermit crab', latin: 'Coenobita', byEye: true, place: 'Maldives', country: 'MV', photo: '/photos/nepal-tibet-india-golden-triangle-2015/diving-in-fish-tank-120/02-blogger-image-96812660.jpg', alt: 'A hermit crab crossing white sand' },
  { kind: 'underwater', name: 'Koi', latin: 'Cyprinus rubrofuscus', byEye: true, place: 'Hakone, Japan', country: 'JP', photo: '/photos/instagram/manual-japan-2022-hakone-koi/1.jpg' },
  { kind: 'underwater', name: 'Neon green algae', place: 'Silfra, Iceland', country: 'IS', photo: '/photos/iceland-germany-austria-croatia-bosnia-2013/diving-between-tectonic-plates-in-35/04-P8303785.JPG', alt: 'Bright green algae over cracked rock just under the surface' },
  // ---- plants ----
  { kind: 'plants', name: 'Giant groundsels', latin: 'Dendrosenecio kilimanjari', byEye: true, place: 'Kilimanjaro, Tanzania', country: 'TZ', photo: '/photos/instagram/17984589823025594/1.jpg' },
  { kind: 'plants', name: 'Giant lobelias', latin: 'Lobelia deckenii', byEye: true, place: 'Baranco Camp, Kilimanjaro', country: 'TZ', photo: '/photos/africa-and-egypt-2018/baranco-camp-day-4-3900m-92818/08-20180928_115808.jpg', alt: 'Green rosettes edged in purple beside a boulder' },
  { kind: 'plants', name: 'Baobab', latin: 'Adansonia digitata', place: 'Tarangire, Tanzania', country: 'TZ', photo: '/photos/instagram/17987604190007705/1.jpg' },
  { kind: 'plants', name: 'Bananas', latin: 'Musa', byEye: true, place: 'Mto wa Mbu, Tanzania', country: 'TZ', photo: '/photos/instagram/17944946386194169/1.jpg' },
  { kind: 'plants', name: 'Green tea', latin: 'Camellia sinensis', byEye: true, place: 'Queen Elizabeth National Park, Uganda', country: 'UG', photo: '/photos/instagram/17990270785026164/1.jpg', alt: 'Fields of green tea' },
  { kind: 'plants', name: 'Orange fungus', place: 'Bwindi, Uganda', country: 'UG', photo: '/photos/instagram/17991161407005448/1.jpg', alt: 'Small orange trumpets of fungus growing from a fallen branch' },
  { kind: 'plants', name: 'Tropical pitcher plants', latin: 'Nepenthes', byEye: true, place: 'Northern Thailand', country: 'TH', photo: '/photos/instagram/manual-sea-2007-pitcher-plants/1.jpg', alt: 'A tray of small pitcher plants for sale at a market' },
  { kind: 'plants', name: 'Purple flowers', place: 'Danum Valley, Borneo', country: 'MY', photo: '/photos/k2pakistanseasia2024/danum-valley-the-land-of-untouched-nature-incl-leeches/01-IMG_2882_Original.jpg', alt: 'Strings of small purple flowers hanging in the rainforest' },
  { kind: 'plants', name: 'Spider lilies', latin: 'Hymenocallis', byEye: true, place: 'Bangalore, India', country: 'IN', photo: '/photos/india-sjsu-trip-2009/friday-5-hour-spa-day/02-P1010225.JPG', alt: 'Flowers with long thin white petals' },
  { kind: 'plants', name: 'Sodom’s apple milkweed', latin: 'Calotropis procera', byEye: true, place: 'Jaisalmer, India', country: 'IN', photo: '/photos/instagram/17843965924104220/1.jpg', alt: 'Pink milkweed flowers framing desert dunes' },
  { kind: 'plants', name: 'Plum blossom', latin: 'Prunus mume', byEye: true, place: 'Tokyo, Japan', country: 'JP', photo: '/photos/japan-2022/all-food-122822/05-15A2D052-6E8D-433E-8BC1-343EDFB24368.jpeg', alt: 'Bright pink plum blossom on bare branches against a blue sky' },
  { kind: 'plants', name: 'Espadín agave', latin: 'Agave angustifolia', byEye: true, place: 'Oaxaca, Mexico', country: 'MX', photo: '/photos/instagram/manual-oaxaca-2026/3.jpg', alt: 'Rows of blue-green agave on red earth' },
  { kind: 'plants', name: 'Scotch broom, Chilean firebush and lupins', latin: 'Cytisus scoparius, Embothrium coccineum, Lupinus polyphyllus', byEye: true, place: 'Puerto Octay, Chile', country: 'CL', photo: '/photos/instagram/17845718221189831/1.jpg', alt: 'Yellow broom, a red firebush and purple lupins with mountains behind', said: 'Volcano flora' },
  { kind: 'plants', name: 'Chilean rhubarb by a waterfall', latin: 'Gunnera tinctoria', byEye: true, place: 'Puerto Octay, Chile', country: 'CL', photo: '/photos/instagram/17857285369105487/1.jpg', alt: 'A thin waterfall down a wall of ferns, under the huge leaves of Chilean rhubarb', said: 'Ferns and falls' },
  { kind: 'plants', name: 'Map lichen', latin: 'Rhizocarpon geographicum', byEye: true, place: 'Bariloche, Argentina', country: 'AR', photo: '/photos/instagram/17856976282126312/1.jpg', alt: 'Yellow-green lichen in cracked tiles on pale rock' },
  { kind: 'plants', name: '“Under the hood of a jungle leaf”', place: 'Santa Marta, Colombia', country: 'CO', photo: '/photos/instagram/17856549823082015/1.jpg', alt: 'The fine net of veins in a leaf with the light behind it' },
];
