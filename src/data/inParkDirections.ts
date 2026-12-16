import type { ParkId } from './parks';
import type { ItineraryItem } from '../utils/itinerary';

export interface InParkDirectionGuide {
  landmarkDetail: string;
  steps: string[];
}

const ATTRACTION_DIRECTIONS: Record<string, InParkDirectionGuide> = {
  // MAGIC KINGDOM
  'mk-sdmt': {
    landmarkDetail: 'Cinderella Castle and The Friar’s Nook will be behind you as you enter Fantasyland.',
    steps: [
      'Walk through or around Cinderella Castle into Fantasyland.',
      'Bear right past Prince Charming Regal Carrousel and Winnie the Pooh.',
      'The Seven Dwarfs Mine Train entrance is on your left, across from The Many Adventures of Winnie the Pooh.',
    ],
  },
  'mk-tron': {
    landmarkDetail: 'Space Mountain and Tomorrowland Launch Depot will be on your right.',
    steps: [
      'Walk into Tomorrowland past Cosmic Ray’s Starlight Café.',
      'Keep left past Tomorrowland Speedway and follow the wide walkway beside Space Mountain.',
      'Follow the curved ramp under the white canopy to the TRON Lightcycle / Run entrance.',
    ],
  },
  'mk-tiana': {
    landmarkDetail: 'Big Thunder Mountain Railroad will be just ahead on your left.',
    steps: [
      'Follow the Frontierland boardwalk along the Rivers of America past Country Bear Musical Jamboree.',
      'Continue past Pecos Bill Tall Tale Inn and Cafe.',
      'Turn left under the Frontierland railroad trestle to reach Tiana’s Bayou Adventure.',
    ],
  },
  'mk-space': {
    landmarkDetail: 'Tomorrowland Light & Power Co. and the Astro Orbiter will be on your left.',
    steps: [
      'Enter Tomorrowland and walk straight past Astro Orbiter and the PeopleMover.',
      'Bear right at Star Traders and Auntie Gravity’s Galactic Goodies.',
      'Continue straight toward the white geodesic dome of Space Mountain.',
    ],
  },
  'mk-peter': {
    landmarkDetail: '“it’s a small world” will be directly across the walkway on your left.',
    steps: [
      'Walk past Cinderella Castle into Fantasyland, or cut through from Liberty Square.',
      'Turn left at Pinocchio Village Haus and Columbia Harbour House.',
      'Peter Pan’s Flight is on your right, across from “it’s a small world”.',
    ],
  },
  'mk-haunted': {
    landmarkDetail: 'Columbia Harbour House and the Liberty Square Riverboat dock will be on your left.',
    steps: [
      'Walk into Liberty Square past The Hall of Presidents.',
      'Turn right just past Columbia Harbour House along the waterfront.',
      'Follow the iron-gated path straight into the Haunted Mansion courtyard.',
    ],
  },
  'mk-pirates': {
    landmarkDetail: 'Plaza del Sol Caribe Bazaar and Tortuga Tavern will be on your right.',
    steps: [
      'Cross the bridge into Adventureland past Aloha Isle.',
      'Follow the main path past Jungle Cruise and The Magic Carpets of Aladdin.',
      'Pirates of the Caribbean is on your left under the Spanish fort tower.',
    ],
  },
  'mk-jungle': {
    landmarkDetail: 'Skipper Canteen and Aloha Isle will be on your right.',
    steps: [
      'Cross the Adventureland bridge from the Castle Hub.',
      'Pass Aloha Isle and Walt Disney’s Enchanted Tiki Room on your left.',
      'The Jungle Cruise boathouse entrance is right ahead on your left.',
    ],
  },
  'mk-buzz': {
    landmarkDetail: 'Monsters, Inc. Laugh Floor will be across the walkway on your right.',
    steps: [
      'Cross the Tomorrowland bridge from the Castle Hub.',
      'Pass Monsters, Inc. Laugh Floor on your right.',
      'Buzz Lightyear’s Space Ranger Spin is immediately on your left.',
    ],
  },
  'mk-pooh': {
    landmarkDetail: 'Seven Dwarfs Mine Train will be on your left.',
    steps: [
      'Enter Fantasyland past Cosmic Ray’s Starlight Café or Cinderella Castle.',
      'Walk past Mad Tea Party toward the center of Fantasyland.',
      'The Many Adventures of Winnie the Pooh is on your right, across from Mine Train.',
    ],
  },
  'mk-philhar': {
    landmarkDetail: 'Prince Charming Regal Carrousel will be right behind you.',
    steps: [
      'Walk straight through Cinderella Castle into Fantasyland.',
      'Pass Prince Charming Regal Carrousel in the center courtyard.',
      'Turn left toward Peter Pan’s Flight; Mickey’s PhilharMagic is on your left.',
    ],
  },
  'mk-peoplemover': {
    landmarkDetail: 'Star Traders and Cosmic Ray’s Starlight Café will be nearby on your left.',
    steps: [
      'Enter Tomorrowland past the Astro Orbiter.',
      'Walk under the elevated track toward the center plaza.',
      'Take the moving ramp up to the PeopleMover boarding platform.',
    ],
  },
  'mk-tiki': {
    landmarkDetail: 'Aloha Isle (Dole Whip stand) will be right next to the entrance.',
    steps: [
      'Cross the bridge into Adventureland from the Castle Hub.',
      'Stay left past Swiss Family Treehouse.',
      'Turn left at Aloha Isle into the Enchanted Tiki Room courtyard.',
    ],
  },

  // EPCOT
  'ep-guardians': {
    landmarkDetail: 'Connections Eatery and Creations Shop will be on your left.',
    steps: [
      'Walk past Spaceship Earth toward World Celebration.',
      'Turn left at Connections Eatery and Creations Shop into World Discovery.',
      'Continue past Mission: SPACE; the Wonders of Xandar pavilion is on your left.',
    ],
  },
  'ep-remy': {
    landmarkDetail: 'Crepes À Emporter and the France pavilion fountain will be on your right.',
    steps: [
      'Walk toward World Showcase and cross the bridge between UK and France.',
      'Turn right into the France pavilion along the canal.',
      'Follow the cobblestone path past La Crêperie de Paris to Remy’s Ratatouille Adventure.',
    ],
  },
  'ep-frozen': {
    landmarkDetail: 'Kringla Bakeri Og Kafe will be on your left as you enter Norway.',
    steps: [
      'Walk to the left side of World Showcase Lagoon past the Mexico pyramid.',
      'Continue into the Norway pavilion past Akershus Royal Banquet Hall.',
      'Turn left at Kringla Bakeri Og Kafe to reach the Frozen Ever After queue.',
    ],
  },
  'ep-soarin': {
    landmarkDetail: 'Sunshine Seasons food court will be on your left inside The Land pavilion.',
    steps: [
      'Walk past Spaceship Earth and turn right toward World Nature and The Seas.',
      'Walk up the curved ramp into The Land pavilion.',
      'Take the escalator or stairs down to the lower level; Soarin’ is on the far left past Sunshine Seasons.',
    ],
  },
  'ep-test': {
    landmarkDetail: 'Creations Shop will be on your right as you head into World Discovery.',
    steps: [
      'Walk past Spaceship Earth and turn left at Creations Shop.',
      'Pass Guardians of the Galaxy: Cosmic Rewind on your left.',
      'Continue straight toward the large curved Test Track canopy.',
    ],
  },
  'ep-spaceship': {
    landmarkDetail: 'The EPCOT Main Entrance fountain will be directly behind you.',
    steps: [
      'Walk straight from the main entrance plaza toward the silver geosphere.',
      'Keep to the left side of the sphere base.',
      'The Spaceship Earth queue entrance is right under the sphere.',
    ],
  },
  'ep-land': {
    landmarkDetail: 'Garden Grill Restaurant will be on the upper level above you.',
    steps: [
      'Enter The Land pavilion from World Nature.',
      'Take the escalator or stairs down to the lower level.',
      'Walk past Sunshine Seasons; Living with the Land is on your right.',
    ],
  },
  'ep-mission': {
    landmarkDetail: 'Test Track will be on your right and Cosmic Rewind behind you.',
    steps: [
      'Walk into World Discovery past Connections Eatery.',
      'Continue past Cosmic Rewind toward Test Track.',
      'Turn left at the giant red Mars planet spheres to enter Mission: SPACE.',
    ],
  },
  'ep-gran': {
    landmarkDetail: 'San Angel Inn Restaurante will be straight ahead inside the pyramid.',
    steps: [
      'Walk to the left side of World Showcase Lagoon into the Mexico pavilion.',
      'Climb the steps and enter the indoor Mayan pyramid.',
      'Pass the marketplace booths; Gran Fiesta Tour is on the far left.',
    ],
  },

  // HOLLYWOOD STUDIOS
  'hs-rise': {
    landmarkDetail: 'Docking Bay 7 Food and Cargo will be behind you as you head deeper into Batuu.',
    steps: [
      'Walk into Grand Avenue and pass through the Muppets courtyard tunnel into Galaxy’s Edge.',
      'Keep left past the Resistance X-wing and forest path.',
      'Follow the rocky canyon trail straight to Rise of the Resistance.',
    ],
  },
  'hs-slinky': {
    landmarkDetail: 'Woody’s Lunch Box will be on your right as you enter Toy Story Land.',
    steps: [
      'Walk past the Chinese Theatre and turn right through the archway into Toy Story Land.',
      'Pass Woody’s Lunch Box on your right.',
      'Continue straight toward the giant red coaster track of Slinky Dog Dash.',
    ],
  },
  'hs-tower': {
    landmarkDetail: 'Fairfax Fare and Catalina Eddie’s will be on your left along Sunset Boulevard.',
    steps: [
      'Walk down Hollywood Boulevard and turn right onto Sunset Boulevard.',
      'Continue past the outdoor food stands on your left.',
      'The Hollywood Tower Hotel rises straight ahead at the end of the street.',
    ],
  },
  'hs-mmrr': {
    landmarkDetail: 'The Great Movie Ride courtyard and Center Stage will be right in front of you.',
    steps: [
      'Walk straight down Hollywood Boulevard from the park entrance.',
      'Continue past the Center Stage plaza.',
      'Enter the Chinese Theatre straight ahead for Mickey & Minnie’s Runaway Railway.',
    ],
  },
  'hs-falcon': {
    landmarkDetail: 'Oga’s Cantina and Docking Bay 7 will be just to your left.',
    steps: [
      'Enter Galaxy’s Edge from Toy Story Land or Grand Avenue.',
      'Walk into Black Spire Outpost past the marketplace stalls.',
      'Look for the full-size Millennium Falcon parked in the plaza ahead.',
    ],
  },
  'hs-mania': {
    landmarkDetail: 'Alien Swirling Saucers will be on your right.',
    steps: [
      'Walk into Toy Story Land past Woody’s Lunch Box.',
      'Keep right past Slinky Dog Dash.',
      'Turn right into the carnival midway entrance for Toy Story Mania!.',
    ],
  },
  'hs-frozen': {
    landmarkDetail: '50’s Prime Time Café and Echo Lake will be on your right.',
    steps: [
      'Turn left off Hollywood Boulevard toward Echo Lake.',
      'Walk past Gertie the Dinosaur and 50’s Prime Time Café.',
      'The Hyperion Theater (Frozen Sing-Along) is on your left.',
    ],
  },

  // ANIMAL KINGDOM
  'ak-fop': {
    landmarkDetail: 'Satu’li Canteen and Pongu Pongu will be on your right.',
    steps: [
      'Cross the bridge from Discovery Island into Pandora — The World of Avatar.',
      'Follow the path under the floating mountains past Windtraders.',
      'Turn left past Satu’li Canteen and follow the ramp up to Flight of Passage.',
    ],
  },
  'ak-safari': {
    landmarkDetail: 'Tusker House Restaurant and Dawa Bar will be on your left.',
    steps: [
      'Walk past the Tree of Life and cross the bridge into Africa.',
      'Walk straight through Harambe Village past Tusker House.',
      'Turn left at the Harambe Wildlife Reserve gates for Kilimanjaro Safaris.',
    ],
  },
  'ak-everest': {
    landmarkDetail: 'Yak & Yeti Restaurant and Anandapur Ice Cream Truck will be behind you.',
    steps: [
      'Walk past the Tree of Life and cross the bridge into Asia.',
      'Pass Yak & Yeti Restaurant and Kali River Rapids on your left.',
      'Follow the lakeside path straight to the Expedition Everest mountain.',
    ],
  },
  'ak-navi': {
    landmarkDetail: 'Satu’li Canteen will be straight ahead across the plaza.',
    steps: [
      'Cross the bridge from Discovery Island into Pandora.',
      'Keep left as you pass under the first floating mountain.',
      'The Na’vi River Journey entrance is on your left before Satu’li Canteen.',
    ],
  },
  'ak-lion': {
    landmarkDetail: 'Tusker House Restaurant will be on your right.',
    steps: [
      'Cross the bridge into Harambe Village in Africa.',
      'Turn left just before Tusker House toward the waterfront.',
      'Enter the Harambe Theater on your left for Festival of the Lion King.',
    ],
  },
  'ak-nemo': {
    landmarkDetail: 'Flame Tree Barbecue will be behind you across the bridge.',
    steps: [
      'Walk past the Tree of Life on Discovery Island toward Asia.',
      'Follow the main pathway past the Discovery Island bridge.',
      'The Theater in the Wild is on your right just before entering Asia.',
    ],
  },

  // DISNEYLAND PARK
  'dl-rise': {
    landmarkDetail: 'Docking Bay 7 and Oga’s Cantina will be further east in Black Spire Outpost.',
    steps: [
      'Walk through Critter Country or Frontierland into Star Wars: Galaxy’s Edge.',
      'Follow the forest trail past the Resistance X-wing.',
      'Enter the rocky Resistance bunker on your left for Rise of the Resistance.',
    ],
  },
  'dl-indy': {
    landmarkDetail: 'Jungle Cruise and Bengal Barbecue will be on your right.',
    steps: [
      'Enter Adventureland from the Central Plaza Hub.',
      'Pass the Enchanted Tiki Room and Bengal Barbecue on your right.',
      'Turn left just past Jungle Cruise into the Temple of the Forbidden Eye.',
    ],
  },
  'dl-space': {
    landmarkDetail: 'Star Tours and Alien Pizza Planet will be on your right.',
    steps: [
      'Enter Tomorrowland from the Central Plaza Hub.',
      'Walk past Star Tours and Buzz Lightyear Astro Blasters.',
      'Turn right up the ramp past Alien Pizza Planet toward Space Mountain.',
    ],
  },
  'dl-mmrr': {
    landmarkDetail: 'Roger Rabbit’s Car Toon Spin and Café Daisy will be on your right.',
    steps: [
      'Walk past “it’s a small world” and pass under the Mickey’s Toontown railroad bridge.',
      'Walk straight into the center of Toontown.',
      'The El CapiTOON Theater (Runaway Railway) is straight ahead on your left.',
    ],
  },
  'dl-pirates': {
    landmarkDetail: 'Blue Bayou Restaurant and Café Orleans will be on your left.',
    steps: [
      'Walk past Adventureland into New Orleans Square.',
      'Keep left along the Rivers of America waterfront.',
      'Pirates of the Caribbean is under the New Orleans Square bridge on your left.',
    ],
  },
  'dl-haunted': {
    landmarkDetail: 'Tiana’s Palace and Harbour Galley will be behind you.',
    steps: [
      'Walk through New Orleans Square past Pirates of the Caribbean.',
      'Continue past Tiana’s Palace toward Critter Country.',
      'The Haunted Mansion gates are on your right overlooking the river.',
    ],
  },
  'dl-matterhorn': {
    landmarkDetail: 'Pixie Hollow and Finding Nemo Submarine Voyage will be on your right.',
    steps: [
      'Walk past Sleeping Beauty Castle on the right side toward Tomorrowland.',
      'Pass Pixie Hollow and Alice in Wonderland.',
      'The Matterhorn Bobsleds entrance is at the base of the mountain.',
    ],
  },
  'dl-smallworld': {
    landmarkDetail: 'Fantasyland Theatre will be on your left.',
    steps: [
      'Walk through Fantasyland past Matterhorn Bobsleds and Dumbo.',
      'Continue along the wide parade route past Storybook Land.',
      '“it’s a small world” is straight ahead at the white-and-gold clock tower.',
    ],
  },
  'dl-buzz': {
    landmarkDetail: 'Star Tours will be directly across the walkway on your right.',
    steps: [
      'Enter Tomorrowland from the Central Plaza Hub.',
      'Stay left past Astro Orbitor.',
      'Buzz Lightyear Astro Blasters is immediately on your left.',
    ],
  },

  // DISNEY CALIFORNIA ADVENTURE
  'dca-racers': {
    landmarkDetail: 'Flo’s V8 Cafe and Cozy Cone Motel will be on your left and right.',
    steps: [
      'Walk down Buena Vista Street and turn left onto Route 66 into Cars Land.',
      'Walk straight past Cozy Cone Motel and Flo’s V8 Cafe.',
      'Radiator Springs Racers is straight ahead at the Ornament Valley rockwork.',
    ],
  },
  'dca-guardians': {
    landmarkDetail: 'Pym Test Kitchen and Avengers Headquarters will be on your right.',
    steps: [
      'Turn left off Buena Vista Street into Hollywood Land or Avengers Campus.',
      'Follow the walkway past the Hyperion Theater.',
      'The Collector’s Fortress (Mission: BREAKOUT!) towers straight ahead.',
    ],
  },
  'dca-incredicoaster': {
    landmarkDetail: 'Lamplight Lounge and Pixar Pal-A-Round will be on your right.',
    steps: [
      'Walk past Carthay Circle and cross the bridge into Pixar Pier.',
      'Turn left past Jack-Jack Cookie Num Nums.',
      'Enter the Incredicoaster launch station right on the boardwalk.',
    ],
  },
  'dca-web': {
    landmarkDetail: 'Pym Test Kitchen will be directly across the courtyard on your right.',
    steps: [
      'Walk past Carthay Circle and turn left into Avengers Campus.',
      'Pass the Quinjet and Avengers Headquarters.',
      'WEB SLINGERS is on your left across from Pym Test Kitchen.',
    ],
  },
  'dca-soarin': {
    landmarkDetail: 'Smokejumpers Grill will be right next to the entrance on your left.',
    steps: [
      'Turn right off Buena Vista Street into Grizzly Peak Airfield.',
      'Pass Humphrey’s Service & Supplies and Smokejumpers Grill.',
      'Soarin’ Around the World is inside the hangar on your right.',
    ],
  },
  'dca-midway': {
    landmarkDetail: 'Pixar Pal-A-Round and Bing Bong’s Sweet Stuff will be on your right.',
    steps: [
      'Cross the bridge into Pixar Pier past Lamplight Lounge.',
      'Walk along the boardwalk past Incredicoaster.',
      'Toy Story Midway Mania! is on your left beneath the carnival marquee.',
    ],
  },
  'dca-monsters': {
    landmarkDetail: 'Award Wieners and Studio Catering Co. will be on your right.',
    steps: [
      'Turn left off Buena Vista Street into Hollywood Land.',
      'Walk past Disney Theater and Award Wieners.',
      'Monsters, Inc. is on your left near the end of Hollywood Boulevard.',
    ],
  },
};

const FINALE_DIRECTIONS: Record<ParkId, InParkDirectionGuide> = {
  mk: {
    landmarkDetail: 'Casey’s Corner and Main Street Confectionery will be behind you.',
    steps: [
      'Walk toward the Central Plaza Hub in front of Cinderella Castle.',
      'Aim for the center lawn or Main Street, U.S.A. with a clear view of the castle.',
      'Arrive 30–35 minutes before showtime to claim your viewing spot.',
    ],
  },
  epcot: {
    landmarkDetail: 'Port of Entry and Disney Traders will be at the front edge of the lagoon.',
    steps: [
      'Walk toward World Showcase Lagoon from World Celebration or any pavilion.',
      'Find an unobstructed spot along the railing between Mexico and Canada or near Italy.',
      'Avoid standing directly behind tall trees or islands for the clearest lagoon view.',
    ],
  },
  hs: {
    landmarkDetail: 'Beauty and the Beast — Live on Stage will be on your left as you enter.',
    steps: [
      'Walk down Sunset Boulevard past Tower of Terror.',
      'Turn right into the Fantasmic! entrance path.',
      'Follow Cast Member directions into the Hollywood Hills Amphitheater seating.',
    ],
  },
  ak: {
    landmarkDetail: 'Discovery Island Trails and Island Mercantile will be on either side.',
    steps: [
      'Walk toward the center of Discovery Island.',
      'Gather in the plaza directly in front of the Tree of Life.',
      'Stay for the projection awakenings after dusk.',
    ],
  },
  dl: {
    landmarkDetail: 'Jolly Holiday Bakery Cafe and Plaza Inn will be on either side of the Hub.',
    steps: [
      'Walk toward the Central Plaza Hub on Main Street, U.S.A.',
      'Claim a spot facing Sleeping Beauty Castle (or near “it’s a small world” for projections).',
      'Keep walkways clear of strollers until showtime.',
    ],
  },
  dca: {
    landmarkDetail: 'Pixar Pier and Lamplight Lounge will be across Paradise Bay.',
    steps: [
      'Walk toward Paradise Gardens Park along the waterfront.',
      'Check your Virtual Queue color zone sign near Golden Zephyr and The Little Mermaid.',
      'Enter your designated Paradise Bay viewing terrace.',
    ],
  },
};

export function getInParkDirections(
  item: Pick<ItineraryItem, 'kind' | 'attractionId' | 'parkId' | 'title' | 'land'>,
  cardinal: string | null,
  fallbackParkId: ParkId
): InParkDirectionGuide {
  const leadStep = cardinal
    ? `Head ${cardinal} along the main park walkway.`
    : 'Follow the main park walkway toward your destination.';

  if (item.kind === 'attraction' && item.attractionId && ATTRACTION_DIRECTIONS[item.attractionId]) {
    const guide = ATTRACTION_DIRECTIONS[item.attractionId];
    return {
      landmarkDetail: guide.landmarkDetail,
      steps: [
        cardinal ? `Head ${cardinal}. ${guide.steps[0]}` : guide.steps[0],
        ...guide.steps.slice(1),
      ],
    };
  }

  if (item.kind === 'finale') {
    const pId = item.parkId ?? fallbackParkId;
    const guide = FINALE_DIRECTIONS[pId];
    return {
      landmarkDetail: guide.landmarkDetail,
      steps: [
        cardinal ? `Head ${cardinal}. ${guide.steps[0]}` : guide.steps[0],
        ...guide.steps.slice(1),
      ],
    };
  }

  if (item.kind === 'transit') {
    return {
      landmarkDetail: 'Follow overhead park exit signs toward your chosen Park Hop pickup station.',
      steps: [
        leadStep,
        'Head toward the park’s main exit / transportation plaza.',
        'Board your selected transit option below to hop to the next park.',
      ],
    };
  }

  return {
    landmarkDetail: `${item.land} landmarks will guide you to ${item.title}.`,
    steps: [
      leadStep,
      `Continue into ${item.land} and follow directional signs for ${item.title}.`,
    ],
  };
}
