import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  Calendar,
  Check,
  Clock,
  CloudRain,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Trash2,
  Zap,
} from 'lucide-react';
import { ATTRACTIONS, PARKS, type ParkId, type ResortId } from '../data/parks';
import type { PaceStyle } from '../utils/calculator';
import {
  analyzeDayCapacity,
  findSwapAttraction,
  formatMinutes,
  generateItinerary,
  getParkCloseMin,
  recalculateTimeline,
  type ItineraryItem,
} from '../utils/itinerary';

export interface SavedDayPlan {
  dayIndex: number;
  dateLabel: string;
  resort: ResortId;
  primaryParkId: ParkId;
  parkHop: boolean;
  hopParkIds: ParkId[];
  arrivalTimeMin: number;
  useLL: boolean;
  minChildHeight: number;
  selectedRides: string[];
  items: ItineraryItem[];
}

interface DynamicItineraryProps {
  initialResort: ResortId;
  initialPace: PaceStyle;
  checkInDate: string;
  parkDays: number;
  isPro: boolean;
  onRequestUnlock: () => void;
}

const DEFAULT_SELECTED: Record<ParkId, string[]> = {
  mk: ['mk-sdmt', 'mk-tiana', 'mk-peter', 'mk-haunted', 'mk-pirates', 'mk-space'],
  epcot: ['ep-guardians', 'ep-remy', 'ep-frozen', 'ep-soarin', 'ep-test', 'ep-spaceship'],
  hs: ['hs-rise', 'hs-slinky', 'hs-mmrr', 'hs-tower', 'hs-falcon', 'hs-mania'],
  ak: ['ak-fop', 'ak-safari', 'ak-everest', 'ak-navi', 'ak-lion'],
  dl: ['dl-rise', 'dl-indy', 'dl-space', 'dl-mmrr', 'dl-pirates', 'dl-haunted'],
  dca: ['dca-racers', 'dca-guardians', 'dca-incredicoaster', 'dca-web', 'dca-soarin', 'dca-midway'],
};

const ARRIVAL_OPTIONS = [
  { min: 7 * 60 + 30, label: '7:30 AM (Early Entry)' },
  { min: 8 * 60, label: '8:00 AM' },
  { min: 8 * 60 + 30, label: '8:30 AM' },
  { min: 9 * 60, label: '9:00 AM (Standard Open)' },
  { min: 9 * 60 + 30, label: '9:30 AM' },
  { min: 10 * 60, label: '10:00 AM' },
  { min: 11 * 60, label: '11:00 AM' },
  { min: 12 * 60, label: '12:00 PM (Noon)' },
  { min: 13 * 60, label: '1:00 PM' },
  { min: 14 * 60, label: '2:00 PM' },
];

function getDayDateLabel(checkInIso: string, dayOffset: number): string {
  const [y, m, d] = checkInIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + dayOffset);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const DynamicItinerary: React.FC<DynamicItineraryProps> = ({
  initialResort,
  initialPace,
  checkInDate,
  parkDays,
  isPro,
  onRequestUnlock,
}) => {
  const [resort, setResort] = useState<ResortId>(initialResort);
  const [parkId, setParkId] = useState<ParkId>(initialResort === 'wdw' ? 'mk' : 'dl');
  const [parkHop, setParkHop] = useState<boolean>(false);
  const [hopParkIds, setHopParkIds] = useState<ParkId[]>([]);
  const [arrivalTimeMin, setArrivalTimeMin] = useState<number>(9 * 60);
  // Requirement #2: Initial page load to Standby Only
  const [useLL, setUseLL] = useState<boolean>(false);
  const [minChildHeight, setMinChildHeight] = useState<number>(0);
  const [selectedRides, setSelectedRides] = useState<string[]>(
    DEFAULT_SELECTED[initialResort === 'wdw' ? 'mk' : 'dl']
  );

  // Live day-of controls
  const [delayMin, setDelayMin] = useState<number>(0);
  const [rainMode, setRainMode] = useState<boolean>(false);
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customDur, setCustomDur] = useState<number>(45);

  // Requirement #5: Saved Trip Calendar
  const [activeDayIndex, setActiveDayIndex] = useState<number>(0);
  const [savedCalendar, setSavedCalendar] = useState<Record<number, SavedDayPlan>>(() => {
    try {
      const raw = localStorage.getItem('parkcraft_saved_calendar');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [justSavedDay, setJustSavedDay] = useState<number | null>(null);

  const initialGenerated = useMemo(
    () =>
      generateItinerary({
        primaryParkId: initialResort === 'wdw' ? 'mk' : 'dl',
        parkHop: false,
        hopParkIds: [],
        arrivalTimeMin: 9 * 60,
        pace: initialPace,
        useLightningLane: false,
        minChildHeight: 0,
        selectedRideIds: DEFAULT_SELECTED[initialResort === 'wdw' ? 'mk' : 'dl'],
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [items, setItems] = useState<ItineraryItem[]>(initialGenerated.items);
  const [removedAttractions, setRemovedAttractions] = useState<string[]>(
    initialGenerated.removedAttractions
  );

  const activeParks = useMemo(
    () => (parkHop ? [parkId, ...hopParkIds.filter((id) => id !== parkId)] : [parkId]),
    [parkHop, parkId, hopParkIds]
  );

  const resortParks = useMemo(() => PARKS.filter((p) => p.resort === resort), [resort]);
  const parkCloseMin = useMemo(
    () => Math.max(...activeParks.map(getParkCloseMin)),
    [activeParks]
  );

  const capacity = useMemo(
    () =>
      analyzeDayCapacity({
        primaryParkId: parkId,
        parkHop,
        hopParkIds,
        arrivalTimeMin,
        pace: initialPace,
        useLightningLane: useLL,
        minChildHeight,
        selectedRideIds: selectedRides,
      }),
    [parkId, parkHop, hopParkIds, arrivalTimeMin, initialPace, useLL, minChildHeight, selectedRides]
  );

  const rebuildPlan = (overrides?: {
    parkId?: ParkId;
    parkHop?: boolean;
    hopParkIds?: ParkId[];
    arrivalTimeMin?: number;
    useLL?: boolean;
    minChildHeight?: number;
    selectedRides?: string[];
  }) => {
    const nextParkId = overrides?.parkId ?? parkId;
    const nextParkHop = overrides?.parkHop ?? parkHop;
    const nextHopIds = overrides?.hopParkIds ?? hopParkIds;
    const nextArrival = overrides?.arrivalTimeMin ?? arrivalTimeMin;
    const nextLL = overrides?.useLL ?? useLL;
    const nextHeight = overrides?.minChildHeight ?? minChildHeight;
    const nextRides = overrides?.selectedRides ?? selectedRides;

    setDelayMin(0);
    setRainMode(false);
    const generated = generateItinerary({
      primaryParkId: nextParkId,
      parkHop: nextParkHop,
      hopParkIds: nextHopIds,
      arrivalTimeMin: nextArrival,
      pace: initialPace,
      useLightningLane: nextLL,
      minChildHeight: nextHeight,
      selectedRideIds: nextRides,
    });
    setItems(generated.items);
    setRemovedAttractions(generated.removedAttractions);
  };

  const handleResortChange = (r: ResortId) => {
    setResort(r);
    const firstPark: ParkId = r === 'wdw' ? 'mk' : 'dl';
    setParkId(firstPark);
    setParkHop(false);
    setHopParkIds([]);
    const defs = DEFAULT_SELECTED[firstPark];
    setSelectedRides(defs);
    rebuildPlan({ parkId: firstPark, parkHop: false, hopParkIds: [], selectedRides: defs });
  };

  const handleParkChange = (p: ParkId) => {
    setParkId(p);
    const nextHop = hopParkIds.filter((id) => id !== p);
    setHopParkIds(nextHop);
    const defs = [...DEFAULT_SELECTED[p], ...nextHop.flatMap((hp) => DEFAULT_SELECTED[hp].slice(0, 3))];
    setSelectedRides(defs);
    rebuildPlan({ parkId: p, hopParkIds: nextHop, selectedRides: defs });
  };

  const toggleHopPark = (hp: ParkId) => {
    const exists = hopParkIds.includes(hp);
    const nextHop = exists ? hopParkIds.filter((id) => id !== hp) : [...hopParkIds, hp];
    setHopParkIds(nextHop);
    let nextRides = [...selectedRides];
    if (!exists) {
      // Pre-add top 3 rides from the hopped park for convenience
      const extras = DEFAULT_SELECTED[hp].slice(0, 3).filter((id) => !nextRides.includes(id));
      nextRides = [...nextRides, ...extras];
    } else {
      const removedParkRideIds = new Set(
        ATTRACTIONS.filter((a) => a.parkId === hp).map((a) => a.id)
      );
      nextRides = nextRides.filter((id) => !removedParkRideIds.has(id));
    }
    setSelectedRides(nextRides);
    rebuildPlan({ hopParkIds: nextHop, selectedRides: nextRides });
  };

  const toggleRideChip = (id: string) => {
    const next = selectedRides.includes(id)
      ? selectedRides.filter((r) => r !== id)
      : [...selectedRides, id];
    setSelectedRides(next);
    rebuildPlan({ selectedRides: next });
  };

  const applyDelay = (nextDelay: number) => {
    setDelayMin(nextDelay);
    setItems((prev) => recalculateTimeline(prev, arrivalTimeMin, nextDelay, parkCloseMin));
  };

  const toggleRainMode = () => {
    const nextRain = !rainMode;
    setRainMode(nextRain);
    if (!nextRain) {
      rebuildPlan();
      return;
    }

    setItems((prev) => {
      const existingIds = new Set(
        prev.map((i) => i.attractionId).filter((id): id is string => Boolean(id))
      );
      const updated = prev.map((item) => {
        if (item.done || item.kind !== 'attraction' || item.indoor) return item;
        const swap = findSwapAttraction(
          activeParks,
          item.attractionId,
          existingIds,
          minChildHeight,
          true
        );
        if (!swap) return item;
        existingIds.add(swap.id);
        return {
          ...item,
          title: swap.name,
          parkId: swap.parkId,
          land: `${PARKS.find((p) => p.id === swap.parkId)?.shortName} • ${swap.land}`,
          attractionId: swap.id,
          durationMin: swap.durationMin,
          waitMin: useLL && swap.llTier !== 'standby' ? swap.llWaitMin : swap.standbyWaitMin,
          indoor: swap.indoor,
          note: swap.tip,
          swappedFrom: `Rain swap (was ${item.title})`,
        };
      });
      return recalculateTimeline(updated, arrivalTimeMin, delayMin, parkCloseMin);
    });
  };

  const handleSwapRideDown = (uid: string) => {
    setItems((prev) => {
      const existingIds = new Set(
        prev.map((i) => i.attractionId).filter((id): id is string => Boolean(id))
      );
      const updated = prev.map((item) => {
        if (item.uid !== uid) return item;
        const swap = findSwapAttraction(
          activeParks,
          item.attractionId,
          existingIds,
          minChildHeight,
          rainMode
        );
        if (!swap) return item;
        return {
          ...item,
          title: swap.name,
          parkId: swap.parkId,
          land: `${PARKS.find((p) => p.id === swap.parkId)?.shortName} • ${swap.land}`,
          attractionId: swap.id,
          durationMin: swap.durationMin,
          waitMin: useLL && swap.llTier !== 'standby' ? swap.llWaitMin : swap.standbyWaitMin,
          indoor: swap.indoor,
          note: swap.tip,
          swappedFrom: `Ride down swap (was ${item.title})`,
        };
      });
      return recalculateTimeline(updated, arrivalTimeMin, delayMin, parkCloseMin);
    });
  };

  const handleToggleDone = (uid: string) => {
    setItems((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, done: !item.done } : item))
    );
  };

  const handleMove = (index: number, dir: -1 | 1) => {
    setItems((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return recalculateTimeline(copy, arrivalTimeMin, delayMin, parkCloseMin);
    });
  };

  const handleRemove = (uid: string) => {
    setItems((prev) =>
      recalculateTimeline(
        prev.filter((i) => i.uid !== uid),
        arrivalTimeMin,
        delayMin,
        parkCloseMin
      )
    );
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    const newStop: Omit<ItineraryItem, 'computedStartMin' | 'overClosing'> = {
      uid: `custom-${Date.now()}`,
      kind: 'break',
      title: customTitle.trim(),
      land: 'Custom Stop',
      durationMin: customDur,
      waitMin: 0,
      indoor: true,
      strategyTag: 'Break',
      note: 'Custom dining reservation or family break.',
      done: false,
    };
    setItems((prev) => {
      const insertAt = Math.min(prev.length, 3);
      const copy = [...prev];
      copy.splice(insertAt, 0, { ...newStop, computedStartMin: 0 });
      return recalculateTimeline(copy, arrivalTimeMin, delayMin, parkCloseMin);
    });
    setCustomTitle('');
    setShowAddForm(false);
  };

  const saveDayToCalendar = (dayIdx: number) => {
    const plan: SavedDayPlan = {
      dayIndex: dayIdx,
      dateLabel: getDayDateLabel(checkInDate, dayIdx),
      resort,
      primaryParkId: parkId,
      parkHop,
      hopParkIds,
      arrivalTimeMin,
      useLL,
      minChildHeight,
      selectedRides,
      items,
    };
    const next = { ...savedCalendar, [dayIdx]: plan };
    setSavedCalendar(next);
    try {
      localStorage.setItem('parkcraft_saved_calendar', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    setJustSavedDay(dayIdx);
    setTimeout(() => setJustSavedDay(null), 2000);
  };

  const loadDayFromCalendar = (dayIdx: number) => {
    setActiveDayIndex(dayIdx);
    const saved = savedCalendar[dayIdx];
    if (!saved) return;
    setResort(saved.resort);
    setParkId(saved.primaryParkId);
    setParkHop(saved.parkHop);
    setHopParkIds(saved.hopParkIds);
    setArrivalTimeMin(saved.arrivalTimeMin);
    setUseLL(saved.useLL);
    setMinChildHeight(saved.minChildHeight);
    setSelectedRides(saved.selectedRides);
    setItems(saved.items);
    setDelayMin(0);
    setRainMode(false);
  };

  const nextUpIndex = items.findIndex((i) => !i.done);

  return (
    <div>
      <div className="section-intro">
        <div>
          <h1>Dynamic Park-Day Planner</h1>
          <p>
            Build your full-day schedule around your arrival time, Park Hop plans, and must-do
            rides—with live Lightning Lane recommendations and instant day-of swaps.
          </p>
        </div>

        <div className="no-print" style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="cta-secondary"
            onClick={() => (isPro ? window.print() : onRequestUnlock())}
          >
            <Printer size={15} />
            {isPro ? 'Print / Save PDF' : 'Print / PDF (Pro)'}
          </button>
        </div>
      </div>

      {/* Requirement #5: Saved Trip Calendar Strip */}
      <div className="card no-print" style={{ marginBottom: 18, padding: '14px 18px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={16} color="var(--brand-navy)" />
            <strong style={{ fontSize: '0.94rem' }}>Saved Trip Calendar</strong>
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              Save each park day so your whole trip stays ready without re-entering details
            </span>
          </div>
          <button
            type="button"
            className="cta-secondary"
            onClick={() => saveDayToCalendar(activeDayIndex)}
          >
            <BookmarkCheck size={15} />
            {justSavedDay === activeDayIndex
              ? `Saved Day ${activeDayIndex + 1}!`
              : `Save Current Plan to Day ${activeDayIndex + 1}`}
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(auto-fit, minmax(150px, 1fr))`,
            gap: 8,
          }}
        >
          {Array.from({ length: Math.max(1, parkDays) }, (_, idx) => {
            const saved = savedCalendar[idx];
            const isActive = activeDayIndex === idx;
            const savedParkName = saved
              ? [saved.primaryParkId, ...(saved.parkHop ? saved.hopParkIds : [])]
                  .map((id) => PARKS.find((p) => p.id === id)?.shortName)
                  .filter(Boolean)
                  .join(' → ')
              : 'Not saved yet';

            return (
              <button
                key={idx}
                type="button"
                onClick={() => loadDayFromCalendar(idx)}
                style={{
                  textAlign: 'left',
                  padding: '9px 11px',
                  borderRadius: 10,
                  border: isActive
                    ? '1.5px solid var(--brand-blue)'
                    : '1px solid var(--border-light)',
                  background: isActive ? 'var(--brand-blue-soft)' : 'var(--bg-page)',
                  color: 'var(--ink-primary)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 700 }}>
                  <span>Day {idx + 1} • {getDayDateLabel(checkInDate, idx)}</span>
                  {saved && <span style={{ color: 'var(--success)' }}>Saved</span>}
                </div>
                <div
                  style={{
                    fontSize: '0.78rem',
                    color: saved ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    fontWeight: saved ? 600 : 400,
                    marginTop: 2,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {savedParkName}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="itinerary-grid">
        {/* Left Sidebar: Setup */}
        <aside className="card itinerary-sidebar">
          <div className="card-header">
            <h2 className="card-title">Park Setup</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => rebuildPlan()}
              title="Reset schedule"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>

          <div className="form-section">
            <label className="field-label">Resort</label>
            <div className="segmented-group">
              <button
                type="button"
                className={`seg-btn ${resort === 'wdw' ? 'active' : ''}`}
                onClick={() => handleResortChange('wdw')}
              >
                Disney World
              </button>
              <button
                type="button"
                className={`seg-btn ${resort === 'dlr' ? 'active' : ''}`}
                onClick={() => handleResortChange('dlr')}
              >
                Disneyland
              </button>
            </div>
          </div>

          {/* Requirement #3: When do you plan to get to the park? */}
          <div className="form-section">
            <label className="field-label" htmlFor="arrival-time-select">
              When do you plan to get to the park?
            </label>
            <select
              id="arrival-time-select"
              className="select-input"
              value={arrivalTimeMin}
              onChange={(e) => {
                const nextArr = Number(e.target.value);
                setArrivalTimeMin(nextArr);
                rebuildPlan({ arrivalTimeMin: nextArr });
              }}
            >
              {ARRIVAL_OPTIONS.map((opt) => (
                <option key={opt.min} value={opt.min}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-section">
            <label className="field-label" htmlFor="park-select">
              Starting Park
            </label>
            <select
              id="park-select"
              className="select-input"
              value={parkId}
              onChange={(e) => handleParkChange(e.target.value as ParkId)}
            >
              {resortParks.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Requirement #4: Park Hop Option */}
          <div className="form-section">
            <label className="field-label">Park Hop</label>
            <div className="segmented-group" style={{ marginBottom: parkHop ? 8 : 0 }}>
              <button
                type="button"
                className={`seg-btn ${!parkHop ? 'active' : ''}`}
                onClick={() => {
                  setParkHop(false);
                  rebuildPlan({ parkHop: false });
                }}
              >
                1 Park / Day
              </button>
              <button
                type="button"
                className={`seg-btn ${parkHop ? 'active' : ''}`}
                onClick={() => {
                  setParkHop(true);
                  rebuildPlan({ parkHop: true });
                }}
              >
                Park Hop (Multi)
              </button>
            </div>

            {parkHop && (
              <div
                style={{
                  border: '1px solid var(--border-light)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  background: 'var(--bg-page)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                  Hop to additional park(s):
                </span>
                {resortParks
                  .filter((p) => p.id !== parkId)
                  .map((p) => {
                    const checked = hopParkIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: '0.84rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleHopPark(p.id)}
                        />
                        {p.name}
                      </label>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="form-section">
            <label className="field-label" htmlFor="height-select">
              Youngest Kid Height Filter
            </label>
            <select
              id="height-select"
              className="select-input"
              value={minChildHeight}
              onChange={(e) => {
                const h = Number(e.target.value);
                setMinChildHeight(h);
                rebuildPlan({ minChildHeight: h });
              }}
            >
              <option value={0}>No height limit (All rides)</option>
              <option value={38}>At least 38&quot; (excludes 40&quot;+)</option>
              <option value={40}>At least 40&quot; (excludes 42&quot;+)</option>
              <option value={44}>At least 44&quot; (excludes 48&quot;)</option>
            </select>
          </div>

          <div className="form-section">
            <label className="field-label">Line Strategy</label>
            <div className="segmented-group">
              <button
                type="button"
                className={`seg-btn ${!useLL ? 'active' : ''}`}
                onClick={() => {
                  setUseLL(false);
                  rebuildPlan({ useLL: false });
                }}
              >
                Standby Only
              </button>
              <button
                type="button"
                className={`seg-btn ${useLL ? 'active' : ''}`}
                onClick={() => {
                  setUseLL(true);
                  rebuildPlan({ useLL: true });
                }}
              >
                Lightning Lane
              </button>
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Must-Do Attractions ({selectedRides.length})</label>
            {activeParks.map((pId) => {
              const pInfo = PARKS.find((p) => p.id === pId)!;
              const rides = ATTRACTIONS.filter((a) => a.parkId === pId);
              return (
                <div key={pId} style={{ marginBottom: 10 }}>
                  {activeParks.length > 1 && (
                    <div
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        color: 'var(--brand-navy)',
                        marginBottom: 5,
                      }}
                    >
                      {pInfo.shortName}
                    </div>
                  )}
                  <div className="chip-pool">
                    {rides.map((ride) => {
                      const isSelected = selectedRides.includes(ride.id);
                      const tooTall = minChildHeight > 0 && ride.minHeightInches > minChildHeight;
                      return (
                        <button
                          key={ride.id}
                          type="button"
                          disabled={tooTall}
                          className={`ride-chip ${isSelected ? 'selected' : ''} ${
                            tooTall ? 'too-tall' : ''
                          }`}
                          onClick={() => toggleRideChip(ride.id)}
                        >
                          {ride.name}
                          {ride.minHeightInches > 0 ? ` (${ride.minHeightInches}")` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Main Area: Capacity/LL Banner + Live Controls + Full-Day Timeline */}
        <div>
          {/* Requirement #1: Dynamic Lightning Lane ROI Banner based on selected must-do attractions */}
          <div
            className={`verdict-box ${capacity.llRecommended ? 'selective' : 'worth-it'}`}
            style={{ marginBottom: 14 }}
          >
            <div className="verdict-header">
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.92rem' }}>
                <Zap size={16} />
                Day Capacity &amp; Lightning Lane Check
              </strong>
              <span className="verdict-badge">
                {capacity.llRecommended ? 'Lightning Lane Worth It' : 'Fits on Standby'}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--ink-primary)', flex: '1 1 300px' }}>
                {capacity.llBannerText}
              </p>
              {capacity.llRecommended && !useLL && (
                <button
                  type="button"
                  className="cta-secondary"
                  style={{ background: '#fff', borderColor: 'var(--warning)' }}
                  onClick={() => {
                    setUseLL(true);
                    rebuildPlan({ useLL: true });
                  }}
                >
                  <Zap size={14} />
                  Switch to Lightning Lane
                </button>
              )}
            </div>
          </div>

          <div className="live-toolbar">
            <div className="toolbar-group">
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: 'var(--ink-muted)',
                  textTransform: 'uppercase',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Clock size={14} />
                Time Shift:
              </span>
              {[0, 15, 30, 60].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`toggle-pill ${delayMin === m && m > 0 ? 'active-delay' : ''}`}
                  style={
                    delayMin === m && m === 0
                      ? { background: 'var(--brand-navy)', color: '#fff', borderColor: 'var(--brand-navy)' }
                      : undefined
                  }
                  onClick={() => applyDelay(m)}
                >
                  {m === 0 ? 'On Time' : `+${m}m Behind`}
                </button>
              ))}
            </div>

            <div className="toolbar-group">
              <button
                type="button"
                className={`toggle-pill ${rainMode ? 'active-rain' : ''}`}
                onClick={toggleRainMode}
              >
                <CloudRain size={14} />
                {rainMode ? 'Rain Mode: ON' : 'Rain / Heat Swap'}
              </button>

              <button
                type="button"
                className="toggle-pill"
                onClick={() => setShowAddForm((v) => !v)}
              >
                <Plus size={14} />
                Add Meal / Break
              </button>
            </div>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddCustom}
              className="card"
              style={{
                marginBottom: 14,
                padding: 14,
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              <input
                type="text"
                className="text-input"
                style={{ flex: '1 1 220px' }}
                placeholder="e.g. Be Our Guest ADR or Pool Break"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
              />
              <select
                className="select-input"
                style={{ width: 130 }}
                value={customDur}
                onChange={(e) => setCustomDur(Number(e.target.value))}
              >
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
              </select>
              <button
                type="submit"
                className="cta-primary"
                style={{ width: 'auto', padding: '10px 16px' }}
              >
                Insert
              </button>
            </form>
          )}

          {removedAttractions.length > 0 && (
            <div
              className="verdict-box selective"
              style={{ marginBottom: 14, borderColor: '#f59e0b' }}
            >
              <div className="verdict-header">
                <strong style={{ fontSize: '0.9rem', color: 'var(--warning)' }}>
                  Not Enough Time for All Selections
                </strong>
                <span className="verdict-badge">
                  {removedAttractions.length} Removed
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--ink-primary)' }}>
                Some of your selections were removed from your itinerary due to there not being
                enough time before the nighttime show / park close:{' '}
                <strong>{removedAttractions.join(', ')}</strong>. Try arriving earlier, switching to
                Lightning Lane, or removing a Park Hop.
              </p>
            </div>
          )}

          {/* Full-day timeline */}
          <div className="timeline-list">
            {items.map((item, idx) => {
              const isNext = idx === nextUpIndex;
              return (
                <div
                  key={item.uid}
                  className={`timeline-item ${item.done ? 'is-done' : ''} ${
                    isNext ? 'is-next' : ''
                  }`}
                >
                  <div className="time-col">
                    <span className="time-main">{formatMinutes(item.computedStartMin)}</span>
                    <span className="time-dur">~{item.waitMin + item.durationMin}m total</span>
                  </div>

                  <div>
                    <div className="stop-title-row">
                      <span className="stop-title">{item.title}</span>
                      {item.strategyTag && (
                        <span
                          className={`tag ${
                            item.strategyTag === 'Rope Drop'
                              ? 'tag-rope'
                              : item.strategyTag === 'Lightning Lane' ||
                                  item.strategyTag === 'Single Pass'
                                ? 'tag-ll'
                                : item.strategyTag === 'Park Hop'
                                  ? 'tag-swapped'
                                  : 'tag-break'
                          }`}
                        >
                          {item.strategyTag}
                        </span>
                      )}
                      {item.indoor && item.kind === 'attraction' && (
                        <span className="tag tag-indoor">Indoor</span>
                      )}
                      {item.swappedFrom && (
                        <span className="tag tag-swapped">{item.swappedFrom}</span>
                      )}
                    </div>
                    <div className="stop-meta">
                      <strong>{item.land}</strong>
                      {item.kind === 'attraction' && (
                        <>
                          {' '}
                          • Est. wait <span className="mono">{item.waitMin}m</span>
                        </>
                      )}{' '}
                      — {item.note}
                    </div>
                  </div>

                  <div className="stop-actions">
                    <button
                      type="button"
                      className={`icon-btn ${item.done ? 'done-active' : ''}`}
                      onClick={() => handleToggleDone(item.uid)}
                      title="Mark done"
                    >
                      <Check size={13} />
                      {item.done ? 'Done' : 'Check'}
                    </button>

                    {item.kind === 'attraction' && !item.done && (
                      <button
                        type="button"
                        className="icon-btn swap-btn"
                        onClick={() => handleSwapRideDown(item.uid)}
                        title="Ride down? Swap for best nearby alternative"
                      >
                        <RefreshCw size={13} />
                        Swap
                      </button>
                    )}

                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="Move earlier"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === items.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="Move later"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleRemove(item.uid)}
                      title="Skip this stop"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
