import { ATTRACTIONS, PARKS, type ResortId } from '../data/parks';
import { HOTELS, RESTAURANTS, type HotelOption, type RestaurantOption } from '../data/hotelsAndDining';
import { analyzeDayCapacity } from './itinerary';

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
  hotelByNight?: Record<number, string>;
  restaurantCounts: Record<string, number>;
  snacksPerDay: number; // 0, 1, 2
  pace: PaceStyle;
}

export interface DiningPlanTierResult {
  id: 'quick_service' | 'standard' | 'plus';
  name: string;
  packageCost: number;
  extraCashCost: number;
  effectiveTotal: number;
  tableCreditsIncluded: number;
  quickCreditsIncluded: number;
  fitsCredits: boolean;
}

export interface CalcResults {
  nights: number;
  dateSummaryLabel: string;
  dominantTier: DateDemandTier;
  selectedHotel: HotelOption;
  avgHotelNightly: number;
  ticketsCost: number;
  parkHopEnabled: boolean;
  parkHopDays: string[];
  parkHopTicketAddOn: number;
  specialEventCost: number;
  specialEventDays: string[];
  hotelCost: number;
  tableServiceCashCost: number;
  quickServiceCashCost: number;
  snacksCashCost: number;
  foodCost: number;
  llMultiRatePerPersonDay: number;
  llMultiPerPersonTotal: number;
  llMultiCost: number;
  llSingleCost: number;
  llSingleDetails: string[];
  llRecommendedDayCount: number;
  llRecommendedDays: string[];
  extrasCost: number;
  totalCost: number;
  perPersonPerDay: number;
  llVerdict: 'Worth It' | 'Selective Only' | 'Skip & Rope Drop';
  llReason: string;
  hoursSavedPerDay: number;
  costPerHourSaved: number;
  selectedQuickService: RestaurantOption[];
  selectedTableService: RestaurantOption[];
  nonDdpRestaurants: RestaurantOption[];
  ddpTableCreditsNeeded: number;
  ddpQuickCreditsNeeded: number;
  ddpCreditsIncluded: number;
  diningPlanCost: number;
  diningPlanTotalWithNonDdp: number;
  diningPlanVerdict: 'Worth It' | 'Close Call' | 'Pay Out of Pocket';
  diningPlanNote: string;
  recommendedDiningName: string;
  recommendedDiningPackageCost: number;
  recommendedDiningEffectiveTotal: number;
  premiumTierReason: string | null;
  tooManyRestaurantsReason: string | null;
  diningPlanOptions: DiningPlanTierResult[];
}

function getDateDemandTier(date: Date): DateDemandTier {
  const m = date.getMonth() + 1;
  const d = date.getDate();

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

export function getSinglePassRidePrice(rideId: string, tier: DateDemandTier): number {
  if (rideId === 'dl-rise') {
    return tier === 'peak' ? 35 : tier === 'value' ? 28 : 32;
  }
  if (rideId === 'dca-racers') {
    return tier === 'peak' ? 29 : tier === 'value' ? 22 : 26;
  }
  if (rideId === 'mk-tron' || rideId === 'hs-rise') {
    return tier === 'peak' ? 25 : tier === 'value' ? 22 : 24;
  }
  if (rideId === 'ep-guardians') {
    return tier === 'peak' ? 25 : tier === 'value' ? 21 : 23;
  }
  if (rideId === 'ak-fop') {
    return tier === 'peak' ? 20 : tier === 'value' ? 17 : 18;
  }
  if (rideId === 'mk-sdmt') {
    return tier === 'peak' ? 18 : tier === 'value' ? 15 : 16;
  }
  return tier === 'peak' ? 25 : tier === 'value' ? 18 : 22;
}

export function getDaySinglePassCost(
  rideIds: string[],
  dateIso: string,
  partySize: number
): number {
  const tier = getDateDemandTier(parseLocalDate(dateIso));
  return rideIds.reduce((sum, id) => sum + getSinglePassRidePrice(id, tier) * partySize, 0);
}

export function getDayLlMultiPassRate(
  resort: ResortId,
  dateIso: string,
  parkId?: string
): number {
  const tier = getDateDemandTier(parseLocalDate(dateIso));
  if (resort === 'dlr') {
    // Disneyland Multi Pass covers both parks at one flat date-based rate (no Park Hop upcharge)
    return tier === 'value' ? 32 : tier === 'regular' ? 35 : 39;
  }
  // Walt Disney World Multi Pass is priced by starting park & date (no extra charge to Park Hop)
  switch (parkId) {
    case 'mk':
      return tier === 'value' ? 32 : tier === 'regular' ? 37 : 45;
    case 'hs':
      return tier === 'value' ? 27 : tier === 'regular' ? 32 : 39;
    case 'epcot':
      return tier === 'value' ? 24 : tier === 'regular' ? 28 : 37;
    case 'ak':
      return tier === 'value' ? 19 : tier === 'regular' ? 24 : 35;
    default:
      return tier === 'value' ? 26 : tier === 'regular' ? 30 : 39;
  }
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
    hotelByNight,
    restaurantCounts,
    snacksPerDay,
    pace,
  } = inputs;

  const getCount = (id: string) => Math.max(0, restaurantCounts?.[id] ?? 0);

  const totalGuests = Math.max(1, adults + kids);
  const start = parseLocalDate(checkInDate);
  const end = parseLocalDate(checkOutDate);
  const rawNights = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const nights = Math.max(1, Math.min(14, rawNights || 1));

  let peakNights = 0;
  let regularNights = 0;
  let valueNights = 0;

  const selectedHotel =
    HOTELS.find((h) => h.id === hotelId && h.resort === resort) ??
    HOTELS.find((h) => h.resort === resort)!;

  let hotelCostRaw = 0;
  let ticketMultiplierSum = 0;
  let onSiteNights = 0;

  for (let i = 0; i < nights; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    const tier = getDateDemandTier(cur);
    const dow = cur.getDay();
    const isWeekend = dow === 5 || dow === 6;

    if (tier === 'peak') peakNights++;
    else if (tier === 'value') valueNights++;
    else regularNights++;

    const nightHotelId = hotelByNight?.[i] ?? hotelId;
    const nightHotel =
      HOTELS.find((h) => h.id === nightHotelId && h.resort === resort) ?? selectedHotel;
    if (nightHotel.tier !== 'Off-Site') {
      onSiteNights++;
    }

    const seasonHotelMult = tier === 'peak' ? 1.28 : tier === 'value' ? 0.86 : 1.0;
    const weekendHotelMult = isWeekend ? 1.12 : 1.0;
    hotelCostRaw += nightHotel.baseNightlyRate * seasonHotelMult * weekendHotelMult;

    const seasonTicketMult = tier === 'peak' ? 1.18 : tier === 'value' ? 0.88 : 1.0;
    const weekendTicketMult = isWeekend ? 1.06 : 1.0;
    ticketMultiplierSum += seasonTicketMult * weekendTicketMult;
  }
  const hasOnSiteHotelStay = onSiteNights > 0;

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

  let savedCalendar: Record<number, {
    resort?: ResortId;
    dateLabel?: string;
    primaryParkId: string;
    parkHop: boolean;
    hopParkIds: string[];
    arrivalTimeMin: number;
    hasSpecialEventTicket?: boolean;
    useLL: boolean;
    minChildHeight: number;
    selectedRides: string[];
  }> = {};
  try {
    const raw = localStorage.getItem('parkcraft_saved_calendar');
    if (raw) savedCalendar = JSON.parse(raw);
  } catch {
    // ignore storage errors
  }

  const resortParkIdSet = new Set(PARKS.filter((p) => p.resort === resort).map((p) => p.id));
  const plannedKeys = Object.keys(savedCalendar)
    .map(Number)
    .filter((k) => {
      if (Number.isNaN(k) || k < 0 || k >= Math.min(10, parkDays)) return false;
      const dp = savedCalendar[k];
      if (!dp) return false;
      if (dp.resort && dp.resort !== resort) return false;
      return resortParkIdSet.has(dp.primaryParkId as any);
    });

  const parkHopDays: string[] = [];
  const specialEventDays: string[] = [];
  let specialEventPerPersonTotal = 0;

  for (const idx of plannedKeys) {
    const dayPlan = savedCalendar[idx];
    if (dayPlan?.parkHop && (dayPlan.hopParkIds?.length ?? 0) > 0) {
      const parkNames = [dayPlan.primaryParkId, ...dayPlan.hopParkIds]
        .map((id) => PARKS.find((p) => p.id === id)?.shortName)
        .filter(Boolean)
        .join(' → ');
      const dateStr = dayPlan.dateLabel ? ` (${dayPlan.dateLabel})` : '';
      parkHopDays.push(`Day ${idx + 1}${dateStr}: ${parkNames}`);
    }
    if (dayPlan?.hasSpecialEventTicket) {
      const eventRate =
        resort === 'wdw'
          ? dominantTier === 'peak'
            ? 219
            : dominantTier === 'value'
              ? 169
              : 189
          : dominantTier === 'peak'
            ? 189
            : dominantTier === 'value'
              ? 159
              : 169;
      specialEventPerPersonTotal += eventRate;
      const dateStr = dayPlan.dateLabel ? ` (${dayPlan.dateLabel})` : '';
      specialEventDays.push(`Day ${idx + 1}${dateStr} ($${eventRate}/person)`);
    }
  }
  const parkHopEnabled = parkHopDays.length > 0;
  const specialEventCost = Math.round(totalGuests * specialEventPerPersonTotal);

  // Tickets (include Park Hopper + Special Event Ticket add-ons when selected in planner)
  const avgTicketDateMult = ticketMultiplierSum / nights;
  const baseTicketAdult = resort === 'wdw' ? 148 : 144;
  const multiDayDiscount = parkDays >= 5 ? 0.78 : parkDays >= 3 ? 0.88 : 1.0;
  const adultTicketPerDay = baseTicketAdult * avgTicketDateMult * multiDayDiscount;
  const kidTicketPerDay = adultTicketPerDay * 0.94;
  const baseTicketsCost = Math.round(
    parkDays * (adults * adultTicketPerDay + kids * kidTicketPerDay)
  );
  const parkHopPerPerson = parkHopEnabled
    ? parkDays >= 4
      ? 105
      : parkDays >= 2
        ? 95
        : 75
    : 0;
  const parkHopTicketAddOn = Math.round(totalGuests * parkHopPerPerson);
  const ticketsCost = baseTicketsCost + parkHopTicketAddOn + specialEventCost;

  // Selected Quick Service & Table Service must-haves (with visit counts)
  const selectedAll = RESTAURANTS.filter(
    (r) => r.resort === resort && getCount(r.id) > 0
  );
  const selectedQuickService = selectedAll.filter((r) => r.category === 'quick');
  const selectedTableService = selectedAll.filter((r) => r.category === 'table');
  const nonDdpRestaurants = selectedAll.filter((r) => !r.ddpIncluded);

  const totalTableVisits = selectedTableService.reduce((sum, r) => sum + getCount(r.id), 0);

  // Table Service out-of-pocket (~6.5% FL/CA tax + 18% gratuity ≈ 1.245x; CRT includes gratuity so ~1.065x)
  const tsCashMult = (r: RestaurantOption) => (r.id === 'wdw-crt' ? 1.065 : 1.245);
  const tableServiceCashCost = Math.round(
    selectedTableService.reduce(
      (sum, r) => sum + getCount(r.id) * (adults * r.adultPrice + kids * r.kidPrice) * tsCashMult(r),
      0
    )
  );

  const ddpEligibleTsCashCost = Math.round(
    selectedTableService
      .filter((r) => r.ddpIncluded)
      .reduce(
        (sum, r) => sum + getCount(r.id) * (adults * r.adultPrice + kids * r.kidPrice) * tsCashMult(r),
        0
      )
  );

  // Gratuity (~18%) is NOT included on the Disney Dining Plan at Table-Service restaurants (except Cinderella's Royal Table)
  const ddpCoveredTsGratuityCost = Math.round(
    selectedTableService
      .filter((r) => r.ddpIncluded && r.id !== 'wdw-crt')
      .reduce(
        (sum, r) => sum + getCount(r.id) * (adults * r.adultPrice + kids * r.kidPrice) * 0.18,
        0
      )
  );

  const nonDdpCashCost = Math.round(
    nonDdpRestaurants.reduce(
      (sum, r) =>
        sum +
        getCount(r.id) *
          (adults * r.adultPrice + kids * r.kidPrice) *
          (r.category === 'table' ? tsCashMult(r) : 1.07),
      0
    )
  );

  // Quick Service out-of-pocket (~7% tax)
  const quickServiceCashCost = Math.round(
    selectedQuickService.reduce(
      (sum, r) => sum + getCount(r.id) * (adults * r.adultPrice + kids * r.kidPrice) * 1.07,
      0
    )
  );

  const foodDays = Math.max(parkDays, nights);
  const snacksCashCost = Math.round(foodDays * snacksPerDay * totalGuests * 7.5);
  const foodCost = tableServiceCashCost + quickServiceCashCost + snacksCashCost;

  // Lightning Lane Multi Pass + Single Pass (evaluated per planned day, priced by starting park & date — NO Park Hop surcharge)
  const defaultParkForResort = resort === 'wdw' ? 'mk' : 'dl';
  const defaultLlRate = getDayLlMultiPassRate(resort, checkInDate, defaultParkForResort);

  const savedCalTyped = savedCalendar as Record<number, {
    resort?: ResortId;
    dateLabel?: string;
    primaryParkId: string;
    parkHop: boolean;
    hopParkIds: string[];
    arrivalTimeMin: number;
    departureTimeMin?: number;
    hasSpecialEventTicket?: boolean;
    useLL: boolean;
    selectedSinglePassIds?: string[];
    minChildHeight: number;
    selectedRides: string[];
  }>;

  const llRecommendedDays: string[] = [];
  let llRecommendedDayCount = 0;
  let llSinglePerPersonTotal = 0;
  let llMultiPerPersonTotal = 0;
  const llSingleDetails: string[] = [];

  if (plannedKeys.length > 0) {
    for (const idx of plannedKeys) {
      const dayPlan = savedCalTyped[idx];
      if (!dayPlan) continue;
      const dayDateObj = new Date(start);
      dayDateObj.setDate(start.getDate() + idx);
      const dayIso = `${dayDateObj.getFullYear()}-${String(dayDateObj.getMonth() + 1).padStart(2, '0')}-${String(dayDateObj.getDate()).padStart(2, '0')}`;
      const dayTier = getDateDemandTier(dayDateObj);

      const singleIds = dayPlan.selectedSinglePassIds ?? [];
      for (const sId of singleIds) {
        const ride = ATTRACTIONS.find((a) => a.id === sId);
        if (ride) {
          const price = getSinglePassRidePrice(sId, dayTier);
          llSinglePerPersonTotal += price;
          const dateStr = dayPlan.dateLabel ? ` (${dayPlan.dateLabel})` : '';
          llSingleDetails.push(`Day ${idx + 1}${dateStr}: ${ride.name} ($${price}/person)`);
        }
      }
      const cap = analyzeDayCapacity({
        primaryParkId: dayPlan.primaryParkId as any,
        parkHop: dayPlan.parkHop,
        hopParkIds: (dayPlan.hopParkIds ?? []) as any,
        arrivalTimeMin: dayPlan.arrivalTimeMin ?? 9 * 60,
        departureTimeMin: dayPlan.departureTimeMin,
        hasSpecialEventTicket: dayPlan.hasSpecialEventTicket,
        pace,
        useLightningLane: dayPlan.useLL ?? false,
        selectedSinglePassIds: singleIds,
        minChildHeight: dayPlan.minChildHeight ?? 0,
        selectedRideIds: dayPlan.selectedRides ?? [],
      });
      if (cap.llRecommended || dayPlan.useLL) {
        const parkNames = [dayPlan.primaryParkId, ...(dayPlan.parkHop ? dayPlan.hopParkIds : [])]
          .map((id) => PARKS.find((p) => p.id === id)?.shortName)
          .filter(Boolean)
          .join(' → ');
        const dateStr = dayPlan.dateLabel ? ` (${dayPlan.dateLabel})` : '';
        const dayRate = getDayLlMultiPassRate(resort, dayIso, dayPlan.primaryParkId);
        llMultiPerPersonTotal += dayRate;
        llRecommendedDays.push(`Day ${idx + 1}${dateStr}: ${parkNames} ($${dayRate}/person LL Multi Pass)`);
      }
    }
    llRecommendedDayCount = llRecommendedDays.length;
  } else {
    // Fallback before any day is planned
    if (dominantTier === 'peak' || (dominantTier === 'regular' && pace !== 'rope_drop')) {
      llRecommendedDayCount = parkDays;
      for (let i = 0; i < parkDays; i++) {
        llRecommendedDays.push(`Day ${i + 1}`);
      }
    } else if (dominantTier === 'regular') {
      llRecommendedDayCount = Math.min(parkDays, Math.max(1, Math.ceil(parkDays / 2)));
      for (let i = 0; i < llRecommendedDayCount; i++) {
        llRecommendedDays.push(`Day ${i + 1}`);
      }
    }
    llMultiPerPersonTotal = Math.round(llRecommendedDayCount * defaultLlRate);
  }

  const llMultiRatePerPersonDay =
    llRecommendedDayCount > 0 ? Math.round(llMultiPerPersonTotal / llRecommendedDayCount) : defaultLlRate;
  const llMultiCost = Math.round(totalGuests * llMultiPerPersonTotal);
  const llSingleCost = Math.round(totalGuests * llSinglePerPersonTotal);

  const baseHoursSaved = dominantTier === 'peak' ? 3.5 : dominantTier === 'regular' ? 2.5 : 1.6;
  const paceFactor = pace === 'rope_drop' ? 0.95 : pace === 'standard' ? 1.1 : 1.15;
  const hoursSavedPerDay = Number((baseHoursSaved * paceFactor).toFixed(1));
  const costPerHourSaved = Math.round(llMultiRatePerPersonDay / hoursSavedPerDay);

  let llVerdict: CalcResults['llVerdict'] = 'Worth It';
  let llReason = '';

  if (plannedKeys.length > 0) {
    if (llRecommendedDayCount === 0) {
      llVerdict = 'Skip & Rope Drop';
      llReason = `None of your ${plannedKeys.length} planned day(s) exceed Standby capacity—$0 Lightning Lane needed!`;
    } else if (llRecommendedDayCount < parkDays) {
      llVerdict = 'Selective Only';
      llReason = `Recommended only on ${llRecommendedDayCount} of ${parkDays} day(s): ${llRecommendedDays.join(' • ')}. Other planned/light days fit on Standby.`;
    } else {
      llVerdict = 'Worth It';
      llReason = `Recommended for all ${llRecommendedDayCount} planned day(s): ${llRecommendedDays.join(' • ')}.`;
    }
  } else if (dominantTier === 'peak' || (dominantTier === 'regular' && pace !== 'rope_drop')) {
    llVerdict = 'Worth It';
    llReason = `For your ${dominantTier}-demand dates, Lightning Lane Multi Pass saves ~${hoursSavedPerDay} hrs/day (~$${costPerHourSaved}/hr saved per person).`;
  } else if (dominantTier === 'regular' && pace === 'rope_drop') {
    llVerdict = 'Selective Only';
    llReason = `Rope drop covers your top 2–3 rides for free. Consider Multi Pass on ${llRecommendedDayCount} busiest day(s), or plan days in Dynamic Planner for per-day accuracy.`;
  } else {
    llVerdict = 'Skip & Rope Drop';
    llReason = `Your dates fall in a lower-crowd window. Save by arriving 30 min before opening on Standby Only.`;
  }

  // Disney Dining Plans Comparison (WDW — 2026 vs 2027+ rules, applies only to on-site WDW Resort nights)
  const tripYear = start.getFullYear();
  const is2027OrLater = tripYear >= 2027;
  const kidsFreeEligible = resort === 'wdw' && tripYear === 2026 && hasOnSiteHotelStay;
  const standardPlanName = is2027OrLater ? 'Table-Service Dining Plan' : 'Disney Dining Plan';
  const deluxePlanName = 'Deluxe Table-Service Dining Plan';

  const ddpTableCreditsNeeded = selectedTableService.reduce(
    (sum, r) => sum + getCount(r.id) * r.ddpCredits,
    0
  );
  const ddpQuickCreditsNeeded = selectedQuickService
    .filter((r) => r.ddpIncluded)
    .reduce((sum, r) => sum + getCount(r.id), 0);
  const ddpNights = resort === 'wdw' ? onSiteNights : 0;
  const ddpCreditsIncluded = ddpNights;

  let diningPlanCost = 0;
  let diningPlanTotalWithNonDdp = 0;
  let diningPlanVerdict: CalcResults['diningPlanVerdict'] = 'Pay Out of Pocket';
  let diningPlanNote = '';
  let recommendedDiningName = 'Pay Out of Pocket';
  let recommendedDiningPackageCost = 0;
  let recommendedDiningEffectiveTotal = foodCost;
  let premiumTierReason: string | null = null;
  let tooManyRestaurantsReason: string | null = null;
  const diningPlanOptions: DiningPlanTierResult[] = [];

  if (resort === 'dlr') {
    diningPlanVerdict = 'Pay Out of Pocket';
    diningPlanNote =
      'Disneyland does not offer a Dining Plan—your food total reflects paying out of pocket for your chosen restaurants and mobile-order meals.';
  } else if (!hasOnSiteHotelStay) {
    diningPlanVerdict = 'Pay Out of Pocket';
    diningPlanNote =
      'Disney Dining Plans (and the 2026 Kids 3–9 Free Dining offer) require staying at an eligible on-property Walt Disney World Resort hotel. Because you selected an off-property hotel, you will pay out of pocket for all meals.';
  } else {
    const avgTsMealCost =
      ddpTableCreditsNeeded > 0
        ? ddpEligibleTsCashCost / ddpTableCreditsNeeded
        : 58 * totalGuests;
    const avgQsMealCost = (adults * 17.5 + kids * 11) * 1.07;

    const totalSnacksPerPerson = foodDays * snacksPerDay;

    // 2026: Kids 3-9 are free on Quick-Service ($60.47/adult) & Disney Dining Plan ($98.59/adult) with qualifying on-site package.
    // 2027+: Kids Eat Free promo ends; kids 3-9 pay child rates on all 3 plans (QS $62.78/$25.82, TS $99.87/$31.94, Deluxe $163.01/$46.85).
    const tiers: Array<{
      id: DiningPlanTierResult['id'];
      name: string;
      adultRate: number;
      kidRate: number;
      tableCredits: number;
      quickCredits: number;
      snackCredits: number;
    }> = [
      {
        id: 'quick_service',
        name: 'Quick-Service Dining Plan',
        adultRate: is2027OrLater ? 62.78 : 60.47,
        kidRate: kidsFreeEligible ? 0 : 25.82,
        tableCredits: 0,
        quickCredits: ddpNights * 2,
        snackCredits: ddpNights,
      },
      {
        id: 'standard',
        name: standardPlanName,
        adultRate: is2027OrLater ? 99.87 : 98.59,
        kidRate: kidsFreeEligible ? 0 : 31.94,
        tableCredits: ddpNights,
        quickCredits: ddpNights,
        snackCredits: ddpNights,
      },
    ];

    if (is2027OrLater) {
      tiers.push({
        id: 'plus',
        name: deluxePlanName,
        adultRate: 163.01,
        kidRate: 46.85,
        tableCredits: ddpNights * 2,
        quickCredits: ddpNights,
        snackCredits: ddpNights,
      });
    }

    tiers.forEach((tier) => {
      const packageCost = Math.round(ddpNights * (adults * tier.adultRate + kids * tier.kidRate));
      const excessTsCredits = Math.max(0, ddpTableCreditsNeeded - tier.tableCredits);
      const excessQsCredits = Math.max(0, ddpQuickCreditsNeeded - tier.quickCredits);
      const excessSnacks = Math.max(0, totalSnacksPerPerson - tier.snackCredits);
      // Proportion of DDP-eligible Table-Service meals covered by credits still incur ~18% out-of-pocket gratuity
      const coveredTsRatio =
        ddpTableCreditsNeeded > 0
          ? Math.min(1, tier.tableCredits / ddpTableCreditsNeeded)
          : 0;
      const coveredTsTips = Math.round(ddpCoveredTsGratuityCost * coveredTsRatio);
      const extraCashCost = Math.round(
        nonDdpCashCost +
          coveredTsTips +
          excessTsCredits * avgTsMealCost +
          excessQsCredits * avgQsMealCost +
          excessSnacks * totalGuests * 7.5
      );
      const effectiveTotal = packageCost + extraCashCost;
      const fitsCredits =
        ddpTableCreditsNeeded <= tier.tableCredits &&
        ddpQuickCreditsNeeded <= tier.quickCredits &&
        totalSnacksPerPerson <= tier.snackCredits;

      diningPlanOptions.push({
        id: tier.id,
        name: tier.name,
        packageCost,
        extraCashCost,
        effectiveTotal,
        tableCreditsIncluded: tier.tableCredits,
        quickCreditsIncluded: tier.quickCredits,
        fitsCredits,
      });
    });

    const bestPlan = [...diningPlanOptions].sort((a, b) => a.effectiveTotal - b.effectiveTotal)[0];
    const standardPlan = diningPlanOptions.find((t) => t.id === 'standard')!;
    const deluxePlan = diningPlanOptions.find((t) => t.id === 'plus');

    diningPlanCost = standardPlan.packageCost;
    diningPlanTotalWithNonDdp = bestPlan.effectiveTotal;

    const maxTableCredits = is2027OrLater ? ddpNights * 2 : ddpNights;
    const maxTierName = is2027OrLater ? deluxePlanName : standardPlanName;

    // Build clear credit-exceeded warnings for Table Service, Quick Service, and Snacks
    const overLimitIssues: string[] = [];

    if (ddpTableCreditsNeeded > maxTableCredits) {
      overLimitIssues.push(
        `Table-Service: ${ddpTableCreditsNeeded} credits selected exceeds the ${maxTierName} limit (${maxTableCredits} credits for ${ddpNights} on-site night${ddpNights === 1 ? '' : 's'}).`
      );
    } else if (
      is2027OrLater &&
      deluxePlan &&
      ddpTableCreditsNeeded > ddpNights &&
      deluxePlan.effectiveTotal > foodCost
    ) {
      overLimitIssues.push(
        `Table-Service: ${ddpTableCreditsNeeded} credits exceed the ${standardPlanName} (${ddpNights} credits), and upgrading to ${deluxePlanName} costs more than paying out of pocket.`
      );
    }

    if (ddpQuickCreditsNeeded > bestPlan.quickCreditsIncluded) {
      overLimitIssues.push(
        `Quick-Service: ${ddpQuickCreditsNeeded} visits selected exceeds the ${bestPlan.quickCreditsIncluded} Quick-Service credit(s) included on the ${bestPlan.name} (extra meals are paid out of pocket).`
      );
    }

    if (totalSnacksPerPerson > ddpNights) {
      overLimitIssues.push(
        `Snacks: ${totalSnacksPerPerson} snacks/person planned exceeds the ${ddpNights} snack credit(s) included (1 per on-site night; extra snacks are paid out of pocket).`
      );
    }

    if (overLimitIssues.length > 0) {
      tooManyRestaurantsReason = overLimitIssues.join(' ');
    }

    const splitStayNote =
      onSiteNights < nights
        ? ` Dining Plan covers only your ${onSiteNights} on-site night${onSiteNights === 1 ? '' : 's'} (off-site nights are excluded).`
        : '';
    const kidsPolicyNote =
      kids > 0
        ? kidsFreeEligible
          ? ' (Kids 3–9 are free on 2026 Quick-Service & Disney Dining Plan packages with an eligible Disney Resort stay.)'
          : ' (Kids 3–9 pay the 2027+ child dining plan rate—the 2026 Kids Eat Free promo ended Dec 31, 2026.)'
        : '';
    const tipNote =
      ddpTableCreditsNeeded > 0
        ? ' Includes estimated 18% Table-Service gratuities, which are paid out of pocket even on Dining Plans.'
        : '';
    const diff = foodCost - bestPlan.effectiveTotal;

    if (diff >= 50) {
      diningPlanVerdict = 'Worth It';
      recommendedDiningName = bestPlan.name;
      recommendedDiningPackageCost = bestPlan.packageCost;
      recommendedDiningEffectiveTotal = bestPlan.effectiveTotal;
      diningPlanNote = `Purchase the ${bestPlan.name} ($${bestPlan.packageCost.toLocaleString()} package${
        bestPlan.extraCashCost > 0 ? ` + $${bestPlan.extraCashCost.toLocaleString()} out-of-pocket meals/tips` : ''
      }) to save ~$${diff.toLocaleString()} vs. paying all cash.${tipNote}${splitStayNote}${kidsPolicyNote}`;
    } else if (diff >= -60) {
      diningPlanVerdict = 'Close Call';
      recommendedDiningName = bestPlan.name;
      recommendedDiningPackageCost = bestPlan.packageCost;
      recommendedDiningEffectiveTotal = bestPlan.effectiveTotal;
      diningPlanNote = `${bestPlan.name} ($${bestPlan.packageCost.toLocaleString()} package${
        bestPlan.extraCashCost > 0 ? ` + $${bestPlan.extraCashCost.toLocaleString()} out-of-pocket` : ''
      }) is within $${Math.abs(diff)} of paying out of pocket ($${foodCost.toLocaleString()}).${tipNote}${splitStayNote}${kidsPolicyNote}`;
    } else {
      diningPlanVerdict = 'Pay Out of Pocket';
      recommendedDiningName = 'Pay Out of Pocket';
      recommendedDiningPackageCost = foodCost;
      recommendedDiningEffectiveTotal = foodCost;
      diningPlanNote = `Paying out of pocket ($${foodCost.toLocaleString()}) saves ~$${Math.abs(
        diff
      ).toLocaleString()} compared to the ${bestPlan.name} ($${bestPlan.effectiveTotal.toLocaleString()}).${tipNote}${splitStayNote}${kidsPolicyNote}`;
    }

    // Clearly explain Dining Plan tier requirements when a Dining Plan is recommended (or warn if QS excludes TS selections)
    if (bestPlan.id === 'quick_service' && selectedTableService.length > 0 && diningPlanVerdict !== 'Pay Out of Pocket') {
      premiumTierReason = `Note: Your Table-Service selection(s) (${selectedTableService
        .map((r) => r.name)
        .join(', ')}) are NOT included in the Quick-Service Dining Plan—you would pay ~$${tableServiceCashCost.toLocaleString()} out of pocket for those meals.`;
    } else if (bestPlan.id === 'plus' && diningPlanVerdict !== 'Pay Out of Pocket') {
      const hasTwoCreditMeal = selectedTableService.some((r) => r.ddpCredits === 2);
      premiumTierReason = hasTwoCreditMeal
        ? `Why ${deluxePlanName} is needed: You selected 2-credit Signature/Castle dining (${selectedTableService
            .filter((r) => r.ddpCredits === 2)
            .map((r) => r.name)
            .join(', ')}), using ${ddpTableCreditsNeeded} Table-Service credits—more than the ${standardPlanName}'s ${ddpNights} credit(s).`
        : `Why ${deluxePlanName} is needed: Your ${ddpTableCreditsNeeded} Table-Service credits exceed the ${standardPlanName}'s 1 credit/night (${ddpNights} credits).`;
    } else if (bestPlan.id === 'standard' && ddpTableCreditsNeeded > 0 && diningPlanVerdict !== 'Pay Out of Pocket') {
      premiumTierReason = `Why ${standardPlanName} is needed over Quick-Service: Your plan includes ${totalTableVisits} Table-Service / Character visit(s) (${ddpTableCreditsNeeded} credits), which are not covered by the Quick-Service Dining Plan.`;
    }
  }

  const extrasCost = Math.round(totalGuests * 25 * parkDays * 0.5);
  const llIncluded = llMultiCost + llSingleCost;
  const totalCost = ticketsCost + hotelCost + foodCost + llIncluded + extrasCost;
  const perPersonPerDay = Math.round(totalCost / Math.max(1, totalGuests * parkDays));

  return {
    nights,
    dateSummaryLabel,
    dominantTier,
    selectedHotel,
    avgHotelNightly,
    ticketsCost,
    parkHopEnabled,
    parkHopDays,
    parkHopTicketAddOn,
    specialEventCost,
    specialEventDays,
    hotelCost,
    tableServiceCashCost,
    quickServiceCashCost,
    snacksCashCost,
    foodCost,
    llMultiRatePerPersonDay,
    llMultiPerPersonTotal,
    llMultiCost,
    llSingleCost,
    llSingleDetails,
    llRecommendedDayCount,
    llRecommendedDays,
    extrasCost,
    totalCost,
    perPersonPerDay,
    llVerdict,
    llReason,
    hoursSavedPerDay,
    costPerHourSaved,
    selectedQuickService,
    selectedTableService,
    nonDdpRestaurants,
    ddpTableCreditsNeeded,
    ddpQuickCreditsNeeded,
    ddpCreditsIncluded,
    diningPlanCost,
    diningPlanTotalWithNonDdp,
    diningPlanVerdict,
    diningPlanNote,
    recommendedDiningName,
    recommendedDiningPackageCost,
    recommendedDiningEffectiveTotal,
    premiumTierReason,
    tooManyRestaurantsReason,
    diningPlanOptions,
  };
}
