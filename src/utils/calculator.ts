import type { ResortId } from '../data/parks';

export type SeasonTier = 'value' | 'regular' | 'peak';
export type HotelTier = 'offsite' | 'value' | 'moderate' | 'deluxe';
export type DiningStyle = 'quick' | 'mixed' | 'table';
export type PaceStyle = 'rope_drop' | 'standard' | 'relaxed';

export interface CalcInputs {
  resort: ResortId;
  adults: number;
  kids: number; // ages 3-9
  parkDays: number;
  nights: number;
  season: SeasonTier;
  hotelTier: HotelTier;
  diningStyle: DiningStyle;
  pace: PaceStyle;
}

export interface CalcResults {
  ticketsCost: number;
  hotelCost: number;
  foodCost: number;
  llMultiCost: number;
  llSingleCost: number;
  extrasCost: number;
  totalCost: number;
  perPersonPerDay: number;
  llVerdict: 'Worth It' | 'Selective Only' | 'Skip & Rope Drop';
  llReason: string;
  hoursSavedPerDay: number;
  costPerHourSaved: number;
  diningPlanCost: number;
  diningPlanVerdict: 'Worth It' | 'Close Call' | 'Pay Out of Pocket';
  diningPlanNote: string;
}

export function calculateTrip(inputs: CalcInputs): CalcResults {
  const { resort, adults, kids, parkDays, nights, season, hotelTier, diningStyle, pace } = inputs;
  const totalGuests = adults + kids;

  // 1. Ticket estimates (per person per day, tapering slightly on multi-day)
  const baseTicketAdult = resort === 'wdw' ? 148 : 139;
  const seasonMult = season === 'value' ? 0.88 : season === 'regular' ? 1.0 : 1.18;
  const multiDayDiscount = parkDays >= 5 ? 0.78 : parkDays >= 3 ? 0.88 : 1.0;

  const adultTicketPerDay = baseTicketAdult * seasonMult * multiDayDiscount;
  const kidTicketPerDay = adultTicketPerDay * 0.94;
  const ticketsCost = Math.round(
    parkDays * (adults * adultTicketPerDay + kids * kidTicketPerDay)
  );

  // 2. Hotel estimates per night
  const hotelRates: Record<ResortId, Record<HotelTier, number>> = {
    wdw: { offsite: 145, value: 195, moderate: 325, deluxe: 620 },
    dlr: { offsite: 185, value: 390, moderate: 510, deluxe: 720 },
  };
  const hotelCost = Math.round(nights * hotelRates[resort][hotelTier] * (season === 'peak' ? 1.22 : season === 'value' ? 0.9 : 1.0));

  // 3. Out-of-pocket food per day (tickets/park days + travel)
  const foodAdultPerDay = diningStyle === 'quick' ? 58 : diningStyle === 'mixed' ? 88 : 132;
  const foodKidPerDay = diningStyle === 'quick' ? 32 : diningStyle === 'mixed' ? 48 : 68;
  const foodDays = Math.max(parkDays, nights);
  const foodCost = Math.round(foodDays * (adults * foodAdultPerDay + kids * foodKidPerDay));

  // 4. Lightning Lane Multi Pass + Single Pass
  const llMultiRate =
    resort === 'wdw'
      ? season === 'value'
        ? 22
        : season === 'regular'
          ? 27
          : 34
      : season === 'value'
        ? 30
        : season === 'regular'
          ? 32
          : 36;

  const llSingleRate = season === 'peak' ? 22 : 17;
  const llMultiCost = Math.round(totalGuests * parkDays * llMultiRate);
  // Assume ~1 Single Pass per guest per 2 park days on average if they buy selectively
  const llSingleCost = Math.round(totalGuests * Math.ceil(parkDays / 2) * llSingleRate);

  // Hours saved per day
  const baseHoursSaved = season === 'peak' ? 3.4 : season === 'regular' ? 2.5 : 1.6;
  const paceFactor = pace === 'rope_drop' ? 0.95 : pace === 'standard' ? 1.1 : 1.15;
  const hoursSavedPerDay = Number((baseHoursSaved * paceFactor).toFixed(1));
  const dailyLLPerPerson = llMultiRate;
  const costPerHourSaved = Math.round(dailyLLPerPerson / hoursSavedPerDay);

  let llVerdict: CalcResults['llVerdict'] = 'Worth It';
  let llReason = '';

  if (season === 'peak' || (season === 'regular' && pace !== 'rope_drop')) {
    llVerdict = 'Worth It';
    llReason = `At ${season} crowds, Lightning Lane Multi Pass saves ~${hoursSavedPerDay} hrs/day (about $${costPerHourSaved}/hr saved per person). Huge stress reducer.`;
  } else if (season === 'regular' && pace === 'rope_drop') {
    llVerdict = 'Selective Only';
    llReason = `Rope drop covers your top 2–3 rides for free. Consider Multi Pass only on your busiest park day, or buy 1–2 Single Passes for headline rides.`;
  } else {
    llVerdict = 'Skip & Rope Drop';
    llReason = `Value-season waits are manageable. Save $${llMultiCost.toLocaleString()} by arriving 30 min before opening and using standby smartly.`;
  }

  // 5. Disney Dining Plan Comparison (WDW feature; for DLR show food comparison note)
  // WDW Standard Dining Plan ~ $94.28/adult/night, $29.69/kid/night
  const diningPlanCost =
    resort === 'wdw'
      ? Math.round(nights * (adults * 94 + kids * 30))
      : foodCost;

  let diningPlanVerdict: CalcResults['diningPlanVerdict'] = 'Pay Out of Pocket';
  let diningPlanNote = '';

  if (resort === 'dlr') {
    diningPlanVerdict = 'Pay Out of Pocket';
    diningPlanNote =
      'Disneyland does not offer the Disney Dining Plan—paying out of pocket + mobile ordering quick service is the smartest move.';
  } else if (diningStyle === 'table' && kids >= 1) {
    diningPlanVerdict = 'Worth It';
    diningPlanNote = `With character/table meals and kids (only $30/night for kids!), the WDW Dining Plan ($${diningPlanCost.toLocaleString()}) beats or matches your ~$${foodCost.toLocaleString()} out-of-pocket estimate.`;
  } else if (diningStyle === 'mixed' && kids >= 2) {
    diningPlanVerdict = 'Close Call';
    diningPlanNote = `Dining Plan ($${diningPlanCost.toLocaleString()}) vs. Out-of-Pocket ($${foodCost.toLocaleString()}). Worth it only if you do at least 2 character buffets.`;
  } else {
    diningPlanVerdict = 'Pay Out of Pocket';
    diningPlanNote = `You'll likely save ~$${Math.max(0, diningPlanCost - foodCost).toLocaleString()} paying out of pocket instead of the $${diningPlanCost.toLocaleString()} Dining Plan.`;
  }

  const extrasCost = Math.round(totalGuests * 35 * parkDays * 0.5); // parking/souvenirs/snacks buffer
  const totalCost = ticketsCost + hotelCost + foodCost + (llVerdict === 'Skip & Rope Drop' ? 0 : llMultiCost) + extrasCost;
  const perPersonPerDay = Math.round(totalCost / Math.max(1, totalGuests * parkDays));

  return {
    ticketsCost,
    hotelCost,
    foodCost,
    llMultiCost,
    llSingleCost,
    extrasCost,
    totalCost,
    perPersonPerDay,
    llVerdict,
    llReason,
    hoursSavedPerDay,
    costPerHourSaved,
    diningPlanCost,
    diningPlanVerdict,
    diningPlanNote,
  };
}
