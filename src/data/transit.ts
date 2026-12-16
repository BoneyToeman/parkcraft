import type { ParkId } from './parks';

export interface TransitOption {
  mode: 'Skyliner' | 'Monorail' | 'Bus' | 'Boat' | 'Walk';
  estMinutes: number;
  rangeLabel: string;
  pickupLocation: string;
}

export interface ParkHopRoute {
  from: ParkId;
  to: ParkId;
  recommended: TransitOption;
  alternatives: TransitOption[];
}

const ROUTES: ParkHopRoute[] = [
  // Magic Kingdom <-> EPCOT
  {
    from: 'mk',
    to: 'epcot',
    recommended: {
      mode: 'Monorail',
      estMinutes: 25,
      rangeLabel: '22–28 min',
      pickupLocation: 'MK Monorail Station (just outside Main Gate; transfer at TTC to EPCOT Loop)',
    },
    alternatives: [
      {
        mode: 'Bus',
        estMinutes: 30,
        rangeLabel: '25–35 min',
        pickupLocation: 'MK Main Entrance Bus Loop (follow signs to EPCOT bay)',
      },
    ],
  },
  {
    from: 'epcot',
    to: 'mk',
    recommended: {
      mode: 'Monorail',
      estMinutes: 25,
      rangeLabel: '22–28 min',
      pickupLocation: 'EPCOT Monorail Station (front entrance; transfer at TTC to MK Express)',
    },
    alternatives: [
      {
        mode: 'Bus',
        estMinutes: 30,
        rangeLabel: '25–35 min',
        pickupLocation: 'EPCOT Main Entrance Bus Plaza',
      },
    ],
  },

  // EPCOT <-> Hollywood Studios
  {
    from: 'epcot',
    to: 'hs',
    recommended: {
      mode: 'Skyliner',
      estMinutes: 22,
      rangeLabel: '20–25 min',
      pickupLocation: 'International Gateway Skyliner Station (back exit between France & UK; transfer at Caribbean Beach)',
    },
    alternatives: [
      {
        mode: 'Boat',
        estMinutes: 28,
        rangeLabel: '25–30 min',
        pickupLocation: 'International Gateway Boat Dock (FriendShip Boats)',
      },
      {
        mode: 'Walk',
        estMinutes: 22,
        rangeLabel: '20–25 min',
        pickupLocation: 'International Gateway Walkway (1.1 mi along BoardWalk canal)',
      },
    ],
  },
  {
    from: 'hs',
    to: 'epcot',
    recommended: {
      mode: 'Skyliner',
      estMinutes: 22,
      rangeLabel: '20–25 min',
      pickupLocation: 'Hollywood Studios Skyliner Station (outside Main Entrance; transfer at Caribbean Beach)',
    },
    alternatives: [
      {
        mode: 'Boat',
        estMinutes: 28,
        rangeLabel: '25–30 min',
        pickupLocation: 'Hollywood Studios Boat Dock (to EPCOT International Gateway)',
      },
      {
        mode: 'Walk',
        estMinutes: 22,
        rangeLabel: '20–25 min',
        pickupLocation: 'Canal Walkway past BoardWalk Inn to EPCOT International Gateway',
      },
    ],
  },

  // Magic Kingdom <-> Hollywood Studios
  {
    from: 'mk',
    to: 'hs',
    recommended: {
      mode: 'Bus',
      estMinutes: 30,
      rangeLabel: '25–35 min',
      pickupLocation: 'MK Main Entrance Bus Loop (check digital bay board for Hollywood Studios)',
    },
    alternatives: [],
  },
  {
    from: 'hs',
    to: 'mk',
    recommended: {
      mode: 'Bus',
      estMinutes: 30,
      rangeLabel: '25–35 min',
      pickupLocation: 'Hollywood Studios Bus Loop (outside Main Gate; drops at MK Bus Plaza)',
    },
    alternatives: [],
  },

  // Magic Kingdom <-> Animal Kingdom
  {
    from: 'mk',
    to: 'ak',
    recommended: {
      mode: 'Bus',
      estMinutes: 35,
      rangeLabel: '30–40 min',
      pickupLocation: 'MK Main Entrance Bus Loop (check digital bay board for Animal Kingdom)',
    },
    alternatives: [],
  },
  {
    from: 'ak',
    to: 'mk',
    recommended: {
      mode: 'Bus',
      estMinutes: 35,
      rangeLabel: '30–40 min',
      pickupLocation: 'Animal Kingdom Bus Loop (outside Main Entrance; drops at MK Bus Plaza)',
    },
    alternatives: [],
  },

  // EPCOT <-> Animal Kingdom
  {
    from: 'epcot',
    to: 'ak',
    recommended: {
      mode: 'Bus',
      estMinutes: 30,
      rangeLabel: '25–35 min',
      pickupLocation: 'EPCOT Front Entrance Bus Plaza (near Spaceship Earth)',
    },
    alternatives: [],
  },
  {
    from: 'ak',
    to: 'epcot',
    recommended: {
      mode: 'Bus',
      estMinutes: 30,
      rangeLabel: '25–35 min',
      pickupLocation: 'Animal Kingdom Bus Loop (outside Main Entrance)',
    },
    alternatives: [],
  },

  // Hollywood Studios <-> Animal Kingdom
  {
    from: 'hs',
    to: 'ak',
    recommended: {
      mode: 'Bus',
      estMinutes: 25,
      rangeLabel: '20–30 min',
      pickupLocation: 'Hollywood Studios Bus Loop (outside Main Entrance)',
    },
    alternatives: [],
  },
  {
    from: 'ak',
    to: 'hs',
    recommended: {
      mode: 'Bus',
      estMinutes: 25,
      rangeLabel: '20–30 min',
      pickupLocation: 'Animal Kingdom Bus Loop (outside Main Entrance)',
    },
    alternatives: [],
  },

  // Disneyland <-> DCA
  {
    from: 'dl',
    to: 'dca',
    recommended: {
      mode: 'Walk',
      estMinutes: 8,
      rangeLabel: '5–10 min',
      pickupLocation: 'Main Entrance Esplanade (walk straight across from Disneyland turnstiles to DCA gates)',
    },
    alternatives: [],
  },
  {
    from: 'dca',
    to: 'dl',
    recommended: {
      mode: 'Walk',
      estMinutes: 8,
      rangeLabel: '5–10 min',
      pickupLocation: 'Main Entrance Esplanade (walk straight across from DCA turnstiles to Disneyland gates)',
    },
    alternatives: [],
  },
];

export function getParkHopRoute(from: ParkId, to: ParkId): ParkHopRoute {
  const found = ROUTES.find((r) => r.from === from && r.to === to);
  if (found) return found;
  return {
    from,
    to,
    recommended: {
      mode: 'Bus',
      estMinutes: 30,
      rangeLabel: '25–35 min',
      pickupLocation: 'Main Entrance Bus Loop',
    },
    alternatives: [],
  };
}
