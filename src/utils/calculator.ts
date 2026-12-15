import type { ResortId } from '../data/parks';
import { HOTELS, RESTAURANTS, type HotelOption, type RestaurantOption } from '../data/hotelsAndDining';

export type PaceStyle = 'rope_drop' | 'standard' | 'relaxed';
export type DateDemandTier = 'value' | 'regular' | 'peak';

export interface CalcInputs {
  resort: ResortId;
  adults: number;
  kids: number; // ages 3-9
  checkInDate: string; // YYYY-MM-DD
  checkOutDate: string; // YYYY-MM-DD
  parkDays: number;
  hotelId: string;
  selectedRestaurantIds: string[];
  quickServicePerDay: number; // 0, 1, 2
  snacksPerDay: number; // 0, 1, 2
  pace: PaceStyle;
}

export interface CalcResults {
  nights: number;
  dateSummaryLabel: string;
  dominantTier: DateDemandTier;
  selectedHotel: HotelOption;
  avgHotelNightly: number;
  ticketsCost: number;
  hotelCost: number;
  tableServiceCashCost: number;
  quickServiceCashCost: number;
  snacksCashCost: number;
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
  selectedRestaurants: RestaurantOption[];
  nonDdpRestaurants: RestaurantOption[];
  ddpCreditsNeeded: number;
  ddpCreditsIncluded: number;
  diningPlanCost: number;
  diningPlanTotalWithNonDdp: number;
  diningPlanVerdict: 'Worth It' | 'Close Call' | 'Pay Out of Pocket';
  diningPlanNote: string;
}

function getDateDemandTier(date: Date): DateDemandTier {
  const m = date.getMonth() + 1; // 1-12
  const d = date.getDate();

  // Peak holiday windows: Dec 19-Jan 4, Spring Break Mar 14-Apr 12, July 1-7, Thanksgiving Nov 21-29
  if (
    (m === 12 && d >= 19) ||
    (m === 1 && d <= 4) ||
    (m === 3 && d >= 14) ||
    (m === 4 && d <= 12) ||
    (m === 7 && d <= 7) ||
    (m === 11 && d >= 21 && d <= 29)
  ) {
    return 'peak';
  }

  // Value / off-peak windows: Jan 5-Feb 12, Aug 15-Sep 30, early Dec (1-10)
  if (
    (m === 1 && d >= 5) ||
    (m === 2 && d <= 12) ||
    (m === 8 && d >= 15) ||
    m === 9 ||
    (m === 12 && d <= 10)
  ) {
    return 'value';
  }

  return 'regular';
}

function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function calculateTrip(inputs: CalcInputs): CalcResults {
  const {
    resort,
    adults,
    kids,
    checkInDate,
    checkOutDate,
    parkDays,
    hotelId,
    selectedRestaurantIds,
    quickServicePerDay,
    snacksPerDay,
    pace,
  } = inputs;

  const totalGuests = Math.max(1, adults + kids);
  const start = parseLocalDate(checkInDate);
  const end = parseLocalDate(checkOutDate);
  const rawNights = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const nights = Math.max(1, Math.min(14, rawNights || 1));

  // Evaluate each night of the stay for exact date-based pricing
  let peakNights = 0;
  let regularNights = 0;
  let valueNights = 0;

  const selectedHotel =
    HOTELS.find((h) => h.id === hotelId && h.resort === resort) ??
    HOTELS.find((h) => h.resort === resort)!;

  let hotelCostRaw = 0;
  let ticketMultiplierSum = 0;

  for (let i = 0; i < nights; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    const tier = getDateDemandTier(cur);
    const dow = cur.getDay(); // 0 Sun, 5 Fri, 6 Sat
    const isWeekend = dow === 5 || dow === 6;

    if (tier === 'peak') peakNights++;
    else if (tier === 'value') valueNights++;
    else regularNights++;

    const seasonHotelMult = tier === 'peak' ? 1.28 : tier === 'value' ? 0.86 : 1.0;
    const weekendHotelMult = isWeekend ? 1.12 : 1.0;
    hotelCostRaw += selectedHotel.baseNightlyRate * seasonHotelMult * weekendHotelMult;

    const seasonTicketMult = tier === 'peak' ? 1.18 : tier === 'value' ? 0.88 : 1.0;
    const weekendTicketMult = isWeekend ? 1.06 : 1.0;
    ticketMultiplierSum += seasonTicketMult * weekendTicketMult;
  }

  const dominantTier: DateDemandTier =
    peakNights >= nights / 2
      ? 'peak'
      : valueNights >= nights / 2
        ? 'value'
        : 'regular';

  const tierParts: string[] = [];
  if (peakNights > 0) tierParts.push(`${peakNights} Peak`);
  if (regularNights > 0) tierParts.push(`${regularNights} Regular`);
  if (valueNights > 0) tierParts.push(`${valueNights} Value`);
  const dateSummaryLabel = `${nights} night${nights > 1 ? 's' : ''} (${tierParts.join(', ')})`;

  const hotelCost = Math.round(hotelCostRaw);
  const avgHotelNightly = Math.round(hotelCost / nights);

  // 1. Tickets based on exact date multipliers + multi-day taper
  const avgTicketDateMult = ticketMultiplierSum / nights;
  const baseTicketAdult = resort === 'wdw' ? 148 : 139;
  const multiDayDiscount = parkDays >= 5 ? 0.78 : parkDays >= 3 ? 0.88 : 1.0;
  const adultTicketPerDay = baseTicketAdult * avgTicketDateMult * multiDayDiscount;
  const kidTicketPerDay = adultTicketPerDay * 0.94;
  const ticketsCost = Math.round(
    parkDays * (adults * adultTicketPerDay + kids * kidTicketPerDay)
  );

  // 2. Exact Restaurant Plan + Quick Service + Snacks
  const selectedRestaurants = RESTAURANTS.filter(
    (r) => r.resort === resort && selectedRestaurantIds.includes(r.id)
  );
  const nonDdpRestaurants = selectedRestaurants.filter((r) => !r.ddpIncluded);

  // Include ~18% tax & gratuity for table-service cash comparison
  const tableServiceCashCost = Math.round(
    selectedRestaurants.reduce(
      (sum, r) => sum + (adults * r.adultPrice + kids * r.kidPrice) * 1.18,
      0
    )
  );

  const nonDdpCashCost = Math.round(
    nonDdpRestaurants.reduce(
      (sum, r) => sum + (adults * r.adultPrice + kids * r.kidPrice) * 1.18,
      0
    )
  );

  const foodDays = Math.max(parkDays, nights);
  const quickServiceCashCost = Math.round(
    foodDays * quickServicePerDay * (adults * 17.5 + kids * 11)
  );
  const snacksCashCost = Math.round(foodDays * snacksPerDay * totalGuests * 7.5);
  const foodCost = tableServiceCashCost + quickServiceCashCost + snacksCashCost;

  // 3. Lightning Lane Multi Pass + Single Pass (date-tier aware)
  const llMultiRate =
    resort === 'wdw'
      ? dominantTier === 'value'
        ? 22
        : dominantTier === 'regular'
          ? 27
          : 35
      : dominantTier === 'value'
        ? 30
        : dominantTier === 'regular'
          ? 32
          : 36;

  const llSingleRate = dominantTier === 'peak' ? 22 : 17;
  const llMultiCost = Math.round(totalGuests * parkDays * llMultiRate);
  const llSingleCost = Math.round(totalGuests * Math.ceil(parkDays / 2) * llSingleRate);

  const baseHoursSaved = dominantTier === 'peak' ? 3.5 : dominantTier === 'regular' ? 2.5 : 1.6;
  const paceFactor = pace === 'rope_drop' ? 0.95 : pace === 'standard' ? 1.1 : 1.15;
  const hoursSavedPerDay = Number((baseHoursSaved * paceFactor).toFixed(1));
  const costPerHourSaved = Math.round(llMultiRate / hoursSavedPerDay);

  let llVerdict: CalcResults['llVerdict'] = 'Worth It';
  let llReason = '';

  if (dominantTier === 'peak' || (dominantTier === 'regular' && pace !== 'rope_drop')) {
    llVerdict = 'Worth It';
    llReason = `For your ${dominantTier}-demand dates, Lightning Lane Multi Pass saves ~${hoursSavedPerDay} hrs/day (~$${costPerHourSaved}/hr saved per person).`;
  } else if (dominantTier === 'regular' && pace === 'rope_drop') {
    llVerdict = 'Selective Only';
    llReason = `Rope drop covers your top 2–3 rides for free on these dates. Buy Multi Pass only on Magic Kingdom / Hollywood Studios days.`;
  } else {
    llVerdict = 'Skip & Rope Drop';
    llReason = `Your dates fall in a lower-crowd window. Save $${llMultiCost.toLocaleString()} by arriving 30 min before opening.`;
  }

  // 4. Exact Disney Dining Plan Comparison (WDW)
  const ddpCreditsNeeded = selectedRestaurants.reduce((sum, r) => sum + r.ddpCredits, 0);
  const ddpCreditsIncluded = resort === 'wdw' ? nights : 0;
  const diningPlanCost =
    resort === 'wdw' ? Math.round(nights * (adults * 94.28 + kids * 29.69)) : 0;
  // If they picked non-DDP restaurants (like Space 220), they still pay cash for those
  const diningPlanTotalWithNonDdp = diningPlanCost + nonDdpCashCost;

  let diningPlanVerdict: CalcResults['diningPlanVerdict'] = 'Pay Out of Pocket';
  let diningPlanNote = '';

  if (resort === 'dlr') {
    diningPlanVerdict = 'Pay Out of Pocket';
    diningPlanNote =
      'Disneyland does not offer a Dining Plan—your exact food estimate above reflects paying out of pocket for your chosen restaurants + mobile order meals.';
  } else {
    const diff = foodCost - diningPlanTotalWithNonDdp; // positive = DDP saves money
    if (ddpCreditsNeeded > ddpCreditsIncluded) {
      const extraCredits = ddpCreditsNeeded - ddpCreditsIncluded;
      diningPlanNote = `Your selected restaurants require ${ddpCreditsNeeded} Table-Service credits, but a ${nights}-night stay only includes ${ddpCreditsIncluded} credits (${extraCredits} short). `;
    } else {
      diningPlanNote = `Your selected restaurants use ${ddpCreditsNeeded} of your ${ddpCreditsIncluded} included Table-Service credits. `;
    }

    if (nonDdpRestaurants.length > 0) {
      diningPlanNote += `Note: ${nonDdpRestaurants.map((r) => r.name).join(', ')} ${
        nonDdpRestaurants.length === 1 ? 'is' : 'are'
      } NOT on the Dining Plan (+$${nonDdpCashCost.toLocaleString()} out of pocket). `;
    }

    if (diff >= 60) {
      diningPlanVerdict = 'Worth It';
      diningPlanNote += `With your exact restaurants, the Dining Plan saves ~$${diff.toLocaleString()} vs. paying cash.`;
    } else if (diff >= -75) {
      diningPlanVerdict = 'Close Call';
      diningPlanNote += `Dining Plan ($${diningPlanTotalWithNonDdp.toLocaleString()} incl. non-DDP meals) is within $${Math.abs(
        diff
      )} of paying out of pocket ($${foodCost.toLocaleString()}).`;
    } else {
      diningPlanVerdict = 'Pay Out of Pocket';
      diningPlanNote += `Paying out of pocket ($${foodCost.toLocaleString()}) saves ~$${Math.abs(
        diff
      ).toLocaleString()} vs. the Dining Plan ($${diningPlanTotalWithNonDdp.toLocaleString()}).`;
    }
  }

  const extrasCost = Math.round(totalGuests * 25 * parkDays * 0.5);
  const llIncluded = llVerdict === 'Skip & Rope Drop' ? 0 : llMultiCost;
  const totalCost = ticketsCost + hotelCost + foodCost + llIncluded + extrasCost;
  const perPersonPerDay = Math.round(totalCost / Math.max(1, totalGuests * parkDays));

  return {
    nights,
    dateSummaryLabel,
    dominantTier,
    selectedHotel,
    avgHotelNightly,
    ticketsCost,
    hotelCost,
    tableServiceCashCost,
    quickServiceCashCost,
    snacksCashCost,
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
    selectedRestaurants,
    nonDdpRestaurants,
    ddpCreditsNeeded,
    ddpCreditsIncluded,
    diningPlanCost,
    diningPlanTotalWithNonDdp,
    diningPlanVerdict,
    diningPlanNote,
  };
}
