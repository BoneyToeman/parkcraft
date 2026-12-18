import type { ParkId } from './parks';

export interface TransitOption {
  mode: 'Skyliner' | 'Monorail' | 'Bus' | 'Boat' | 'Walk';
  estMinutes: number;
  rangeLabel: string;
  pickupLocation: string;
  pickupLat: number;
  pickupLon: number;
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
      estMinutes: 30,
      rangeLabel: '25–35 min',
      pickupLocation: 'MK Express Monorail Station (just outside Main Gate; transfer at TTC to EPCOT Monorail)',
      pickupLat: 28.4163,
      pickupLon: -81.5812,
    },
    alternatives: [
      {
        mode: 'Bus',
        estMinutes: 35,
        rangeLabel: '30–40 min',
        pickupLocation: 'MK Bus Loop to Beach Club / BoardWalk Inn + 5 min walk to EPCOT International Gateway (direct MK–EPCOT buses only run if Monorail is down)',
        pickupLat: 28.4158,
        pickupLon: -81.5795,
      },
    ],
  },
  {
    from: 'epcot',
    to: 'mk',
    recommended: {
      mode: 'Monorail',
      estMinutes: 30,
      rangeLabel: '25–35 min',
      pickupLocation: 'EPCOT Monorail Station (front entrance; transfer at TTC to MK Express Monorail or Ferry)',
      pickupLat: 28.3765,
      pickupLon: -81.5494,
    },
    alternatives: [
      {
        mode: 'Bus',
        estMinutes: 35,
        rangeLabel: '30–40 min',
        pickupLocation: 'Exit International Gateway to Beach Club / BoardWalk Bus Stop → MK Bus (direct EPCOT–MK buses only run if Monorail is down)',
        pickupLat: 28.3688,
        pickupLon: -81.5542,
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
      pickupLat: 28.3688,
      pickupLon: -81.5539,
    },
    alternatives: [
      {
        mode: 'Boat',
        estMinutes: 28,
        rangeLabel: '25–30 min',
        pickupLocation: 'International Gateway Boat Dock (FriendShip Boats)',
        pickupLat: 28.3685,
        pickupLon: -81.5544,
      },
      {
        mode: 'Walk',
        estMinutes: 22,
        rangeLabel: '20–25 min',
        pickupLocation: 'International Gateway Walkway (1.1 mi along BoardWalk canal)',
        pickupLat: 28.3687,
        pickupLon: -81.5542,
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
      pickupLat: 28.3592,
      pickupLon: -81.5588,
    },
    alternatives: [
      {
        mode: 'Boat',
        estMinutes: 28,
        rangeLabel: '25–30 min',
        pickupLocation: 'Hollywood Studios Boat Dock (to EPCOT International Gateway)',
        pickupLat: 28.3596,
        pickupLon: -81.5597,
      },
      {
        mode: 'Walk',
        estMinutes: 22,
        rangeLabel: '20–25 min',
        pickupLocation: 'Canal Walkway past BoardWalk Inn to EPCOT International Gateway',
        pickupLat: 28.3598,
        pickupLon: -81.5594,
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
      pickupLat: 28.4158,
      pickupLon: -81.5795,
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
      pickupLat: 28.3586,
      pickupLon: -81.5572,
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
      pickupLat: 28.4158,
      pickupLon: -81.5795,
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
      pickupLat: 28.3553,
      pickupLon: -81.5902,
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
      pickupLat: 28.3758,
      pickupLon: -81.5480,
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
      pickupLat: 28.3553,
      pickupLon: -81.5902,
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
      pickupLat: 28.3586,
      pickupLon: -81.5572,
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
      pickupLat: 28.3553,
      pickupLon: -81.5902,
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
      pickupLat: 33.8092,
      pickupLon: -117.9189,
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
      pickupLat: 33.8089,
      pickupLon: -117.9189,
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
      pickupLat: 28.3758,
      pickupLon: -81.5480,
    },
    alternatives: [],
  };
}
