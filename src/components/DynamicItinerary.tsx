import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CloudRain,
  Clock,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ATTRACTIONS, PARKS, type ParkId, type ResortId } from '../data/parks';
import type { PaceStyle } from '../utils/calculator';
import {
  findSwapAttraction,
  formatMinutes,
  generateItinerary,
  recalculateTimeline,
  type ItineraryItem,
} from '../utils/itinerary';

interface DynamicItineraryProps {
  initialResort: ResortId;
  initialPace: PaceStyle;
  initialUseLL: boolean;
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

export const DynamicItinerary: React.FC<DynamicItineraryProps> = ({
  initialResort,
  initialPace,
  initialUseLL,
  isPro,
  onRequestUnlock,
}) => {
  const [resort, setResort] = useState<ResortId>(initialResort);
  const [parkId, setParkId] = useState<ParkId>(initialResort === 'wdw' ? 'mk' : 'dl');
  const [pace, setPace] = useState<PaceStyle>(initialPace);
  const [useLL, setUseLL] = useState<boolean>(initialUseLL);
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

  const [items, setItems] = useState<ItineraryItem[]>(() =>
    generateItinerary({
      parkId: initialResort === 'wdw' ? 'mk' : 'dl',
      pace: initialPace,
      useLightningLane: initialUseLL,
      minChildHeight: 0,
      selectedRideIds: DEFAULT_SELECTED[initialResort === 'wdw' ? 'mk' : 'dl'],
    })
  );

  const park = useMemo(() => PARKS.find((p) => p.id === parkId)!, [parkId]);
  const parkAttractions = useMemo(
    () => ATTRACTIONS.filter((a) => a.parkId === parkId),
    [parkId]
  );

  const baseStartMin = useMemo(() => {
    const [h, m] = park.typicalOpen.split(':').map(Number);
    const offset = pace === 'rope_drop' ? -15 : pace === 'standard' ? 45 : 120;
    return h * 60 + m + offset;
  }, [park, pace]);

  const rebuildPlan = (
    nextParkId: ParkId = parkId,
    nextPace: PaceStyle = pace,
    nextLL: boolean = useLL,
    nextHeight: number = minChildHeight,
    nextRides: string[] = selectedRides
  ) => {
    setDelayMin(0);
    setRainMode(false);
    setItems(
      generateItinerary({
        parkId: nextParkId,
        pace: nextPace,
        useLightningLane: nextLL,
        minChildHeight: nextHeight,
        selectedRideIds: nextRides,
      })
    );
  };

  const handleResortChange = (r: ResortId) => {
    setResort(r);
    const firstPark: ParkId = r === 'wdw' ? 'mk' : 'dl';
    setParkId(firstPark);
    const defs = DEFAULT_SELECTED[firstPark];
    setSelectedRides(defs);
    rebuildPlan(firstPark, pace, useLL, minChildHeight, defs);
  };

  const handleParkChange = (p: ParkId) => {
    setParkId(p);
    const defs = DEFAULT_SELECTED[p];
    setSelectedRides(defs);
    rebuildPlan(p, pace, useLL, minChildHeight, defs);
  };

  const toggleRideChip = (id: string) => {
    const next = selectedRides.includes(id)
      ? selectedRides.filter((r) => r !== id)
      : [...selectedRides, id];
    setSelectedRides(next);
    rebuildPlan(parkId, pace, useLL, minChildHeight, next);
  };

  const applyDelay = (nextDelay: number) => {
    setDelayMin(nextDelay);
    setItems((prev) => recalculateTimeline(prev, baseStartMin, nextDelay));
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
          parkId,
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
          land: swap.land,
          attractionId: swap.id,
          durationMin: swap.durationMin,
          waitMin: useLL && swap.llTier !== 'standby' ? swap.llWaitMin : swap.standbyWaitMin,
          indoor: swap.indoor,
          note: swap.tip,
          swappedFrom: `Rain swap (was ${item.title})`,
        };
      });
      return recalculateTimeline(updated, baseStartMin, delayMin);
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
          parkId,
          item.attractionId,
          existingIds,
          minChildHeight,
          rainMode
        );
        if (!swap) return item;
        return {
          ...item,
          title: swap.name,
          land: swap.land,
          attractionId: swap.id,
          durationMin: swap.durationMin,
          waitMin: useLL && swap.llTier !== 'standby' ? swap.llWaitMin : swap.standbyWaitMin,
          indoor: swap.indoor,
          note: swap.tip,
          swappedFrom: `Ride down swap (was ${item.title})`,
        };
      });
      return recalculateTimeline(updated, baseStartMin, delayMin);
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
      return recalculateTimeline(copy, baseStartMin, delayMin);
    });
  };

  const handleRemove = (uid: string) => {
    setItems((prev) =>
      recalculateTimeline(
        prev.filter((i) => i.uid !== uid),
        baseStartMin,
        delayMin
      )
    );
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    const newStop: Omit<ItineraryItem, 'computedStartMin'> = {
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
      return recalculateTimeline(copy, baseStartMin, delayMin);
    });
    setCustomTitle('');
    setShowAddForm(false);
  };

  const nextUpIndex = items.findIndex((i) => !i.done);
  const visibleLimit = isPro ? items.length : 4;
  const visibleItems = items.slice(0, visibleLimit);
  const hiddenCount = Math.max(0, items.length - visibleLimit);

  return (
    <div>
      <div className="section-intro">
        <div>
          <h1>Dynamic Park-Day Game Plan</h1>
          <p>
            Plans change on the fly. Mark rides done, shift your whole day if you&apos;re running
            late, or swap downed &amp; outdoor rides with one tap.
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

      <div className="itinerary-grid">
        {/* Left Sidebar: Config */}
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

          <div className="form-section">
            <label className="field-label" htmlFor="park-select">
              Select Park
            </label>
            <select
              id="park-select"
              className="select-input"
              value={parkId}
              onChange={(e) => handleParkChange(e.target.value as ParkId)}
            >
              {PARKS.filter((p) => p.resort === resort).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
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
                rebuildPlan(parkId, pace, useLL, h, selectedRides);
              }}
            >
              <option value={0}>No height limit (All rides)</option>
              <option value={38}>At least 38&quot; (excludes 40&quot;+)</option>
              <option value={40}>At least 40&quot; (excludes 42&quot;+)</option>
              <option value={44}>At least 44&quot; (excludes 48&quot;)</option>
            </select>
          </div>

          <div className="form-section">
            <label className="field-label">Arrival Pace</label>
            <div className="segmented-group">
              {(
                [
                  { id: 'rope_drop', label: 'Rope Drop' },
                  { id: 'standard', label: 'Standard' },
                  { id: 'relaxed', label: 'Relaxed' },
                ] as { id: PaceStyle; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`seg-btn ${pace === p.id ? 'active' : ''}`}
                  onClick={() => {
                    setPace(p.id);
                    rebuildPlan(parkId, p.id, useLL, minChildHeight, selectedRides);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Lightning Lane Strategy</label>
            <div className="segmented-group">
              <button
                type="button"
                className={`seg-btn ${useLL ? 'active' : ''}`}
                onClick={() => {
                  setUseLL(true);
                  rebuildPlan(parkId, pace, true, minChildHeight, selectedRides);
                }}
              >
                Using Lightning Lane
              </button>
              <button
                type="button"
                className={`seg-btn ${!useLL ? 'active' : ''}`}
                onClick={() => {
                  setUseLL(false);
                  rebuildPlan(parkId, pace, false, minChildHeight, selectedRides);
                }}
              >
                Standby Only
              </button>
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Must-Do Attractions ({selectedRides.length})</label>
            <div className="chip-pool">
              {parkAttractions.map((ride) => {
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
        </aside>

        {/* Right Main Area: Dynamic Live Controls + Timeline */}
        <div>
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
              <button type="submit" className="cta-primary" style={{ width: 'auto', padding: '10px 16px' }}>
                Insert
              </button>
            </form>
          )}

          {/* Timeline */}
          <div className="timeline-list">
            {visibleItems.map((item, idx) => {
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
                    <span className="time-dur">
                      ~{item.waitMin + item.durationMin}m total
                    </span>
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
                      <strong>{item.land}</strong> • Est. wait{' '}
                      <span className="mono">{item.waitMin}m</span> — {item.note}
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

          {/* $19 One-Time Paywall Gate */}
          {!isPro && hiddenCount > 0 && (
            <div className="paywall-gate">
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--brand-blue)',
                  background: 'var(--brand-blue-soft)',
                  padding: '4px 12px',
                  borderRadius: 999,
                }}
              >
                <Lock size={13} />
                {hiddenCount} more stops in your {park.shortName} plan
              </div>
              <h3 style={{ marginTop: 12, fontSize: '1.35rem' }}>
                Unlock Full-Day Dynamic Plans for All 6 Parks
              </h3>
              <div className="paywall-price">$19</div>
              <p
                style={{
                  margin: '0 auto 18px',
                  maxWidth: 460,
                  fontSize: '0.9rem',
                  color: 'var(--ink-secondary)',
                }}
              >
                One-time payment—not per trip. Use it for every Walt Disney World &amp; Disneyland
                trip, with unlimited live swaps, rain mode, and printable PDF cheat sheets.
              </p>
              <button
                type="button"
                className="cta-primary"
                style={{ maxWidth: 320, margin: '0 auto' }}
                onClick={onRequestUnlock}
              >
                <Sparkles size={16} />
                Unlock Lifetime Access — $19
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
