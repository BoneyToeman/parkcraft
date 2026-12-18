import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { PARKS, type ParkId, type ResortId } from '../data/parks';
import type { DayDurationPref, TripOptimizerPreferences } from '../utils/liveOperations';

interface PlanMyTripModalProps {
  resort: ResortId;
  checkInDate: string;
  initialParkDays: number;
  initialParkHop: boolean;
  initialUseLL: boolean;
  hotelName?: string;
  hasEarlyEntry?: boolean;
  hasExtendedEvening?: boolean;
  optimizing: boolean;
  onClose: () => void;
  onSubmit: (prefs: TripOptimizerPreferences) => void;
}

const DURATION_OPTIONS: Array<{
  value: DayDurationPref;
  label: string;
  sub: string;
}> = [
  { value: 'rope_drop_to_close', label: 'Rope drop to close', sub: 'Full open–close' },
  { value: 'most_of_day', label: 'Most of the day', sub: '~8–9 hrs' },
  { value: 'few_hours', label: 'A few hours', sub: '~4–5 hrs' },
];

const PRIORITY_OPTIONS: Array<{
  value: NonNullable<TripOptimizerPreferences['tripPriority']>;
  label: string;
  desc: string;
}> = [
  { value: 'balanced', label: 'Balanced Mix', desc: 'Best blend of wait times, hours & headliners' },
  { value: 'low_waits', label: 'Lowest Crowds', desc: 'Prioritize shortest lines & event avoidance' },
  { value: 'nighttime', label: 'Full Evenings & Shows', desc: 'Maximize late hours & fireworks' },
  { value: 'thrills', label: 'Thrill Rides', desc: 'Focus itineraries on top thrill headliners' },
  { value: 'family', label: 'Relaxed & Kid-Friendly', desc: 'Easier pace & family favorites' },
];

function formatDayLabel(checkInDate: string, dayIdx: number): string {
  const [y, m, d] = checkInDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + dayIdx);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export const PlanMyTripModal: React.FC<PlanMyTripModalProps> = ({
  resort,
  checkInDate,
  initialParkDays,
  initialParkHop,
  initialUseLL,
  hotelName,
  hasEarlyEntry,
  hasExtendedEvening,
  optimizing,
  onClose,
  onSubmit,
}) => {
  const resortParks = useMemo(
    () => PARKS.filter((p) => p.resort === resort),
    [resort]
  );

  const [step, setStep] = useState<number>(0);
  const [parkDays, setParkDays] = useState<number>(Math.max(1, Math.min(10, initialParkDays)));
  const [parkHop, setParkHop] = useState<boolean>(initialParkHop);
  const [selectedParks, setSelectedParks] = useState<ParkId[]>(() =>
    resortParks.map((p) => p.id)
  );
  const [daysPerPark, setDaysPerPark] = useState<Partial<Record<ParkId, number>>>(() => {
    const init: Partial<Record<ParkId, number>> = {};
    const count = Math.max(1, Math.min(10, initialParkDays));
    resortParks.forEach((p, idx) => {
      init[p.id] = idx < count ? 1 : 0;
    });
    return init;
  });
  const [dayDurations, setDayDurations] = useState<DayDurationPref[]>(() =>
    Array.from({ length: 10 }, () => 'rope_drop_to_close')
  );
  const [useLightningLane, setUseLightningLane] = useState<boolean>(initialUseLL);
  const [tripPriority, setTripPriority] =
    useState<NonNullable<TripOptimizerPreferences['tripPriority']>>('balanced');
  const [okayWithEarlyClose, setOkayWithEarlyClose] = useState<boolean>(false);

  const totalAllocated = useMemo(
    () => resortParks.reduce((sum, p) => sum + (daysPerPark[p.id] ?? 0), 0),
    [resortParks, daysPerPark]
  );

  const needsDaysPerPark = !parkHop && parkDays !== selectedParks.length;

  const rebalanceCountsFor = (nextDays: number, nextSelected: ParkId[]) => {
    const next: Partial<Record<ParkId, number>> = {};
    resortParks.forEach((p) => {
      next[p.id] = 0;
    });
    if (nextSelected.length === 0) return next;
    let remaining = nextDays;
    // Give each selected park 1 day first while remaining > 0
    for (const pId of nextSelected) {
      if (remaining > 0) {
        next[pId] = 1;
        remaining -= 1;
      }
    }
    return next;
  };

  const handleParkDaysChange = (nextDays: number) => {
    const clamped = Math.max(1, Math.min(10, nextDays));
    setParkDays(clamped);
    setDaysPerPark((prev) => {
      const currentSum = resortParks.reduce((s, p) => s + (prev[p.id] ?? 0), 0);
      if (currentSum <= clamped) return prev;
      return rebalanceCountsFor(clamped, selectedParks);
    });
  };

  const togglePark = (pId: ParkId) => {
    setSelectedParks((prev) => {
      const exists = prev.includes(pId);
      const minRequired = parkHop && resortParks.length > 1 ? 2 : 1;
      if (exists && prev.length <= minRequired) return prev;
      const next = exists ? prev.filter((id) => id !== pId) : [...prev, pId];
      setDaysPerPark((prevCounts) => {
        const updated = { ...prevCounts };
        if (exists) {
          updated[pId] = 0;
        } else {
          const sum = resortParks.reduce((s, p) => s + (updated[p.id] ?? 0), 0);
          updated[pId] = sum < parkDays ? 1 : 0;
        }
        return updated;
      });
      return next;
    });
  };

  const adjustParkCount = (pId: ParkId, delta: number) => {
    setDaysPerPark((prev) => {
      const curr = prev[pId] ?? 0;
      const sum = resortParks.reduce((s, p) => s + (prev[p.id] ?? 0), 0);
      if (delta > 0 && sum >= parkDays) return prev;
      const nextVal = Math.max(0, curr + delta);
      if (nextVal > 0 && !selectedParks.includes(pId)) {
        setSelectedParks((sp) => (sp.includes(pId) ? sp : [...sp, pId]));
      }
      return { ...prev, [pId]: nextVal };
    });
  };

  const setAllDurations = (val: DayDurationPref) => {
    setDayDurations(Array.from({ length: 10 }, () => val));
  };

  const handleFinish = () => {
    const activeParks =
      selectedParks.length > 0 ? selectedParks : resortParks.map((p) => p.id);
    const prefs: TripOptimizerPreferences = {
      parkDays,
      parkHop,
      includedParks: activeParks,
      daysPerPark: needsDaysPerPark ? daysPerPark : undefined,
      dayDurationPrefs: dayDurations.slice(0, parkDays),
      useLightningLane,
      tripPriority,
      okayWithEarlyClose,
    };
    onSubmit(prefs);
  };

  const totalSteps = 4;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !optimizing) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 620,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: 16,
          border: '1px solid #cbd5e1',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#f8fafc',
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={17} color="var(--brand-blue)" />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--brand-navy)' }}>
                Plan My Trip
              </div>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                Step {step + 1} of {totalSteps} • Customized to your dates, parks &amp; pace
              </div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            disabled={optimizing}
            onClick={onClose}
            aria-label="Close Plan My Trip"
          >
            <X size={16} />
          </button>
        </div>

        {/* Progress Bar */}
        <div style={{ height: 4, background: '#e2e8f0', width: '100%' }}>
          <div
            style={{
              height: '100%',
              width: `${((step + 1) / totalSteps) * 100}%`,
              background: 'var(--brand-blue)',
              transition: 'width 0.2s ease',
            }}
          />
        </div>

        {/* Body */}
        <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {step === 0 && (
            <>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--brand-navy)', marginBottom: 4 }}>
                  1. How many days do you plan to attend the parks?
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: 10 }}>
                  Starting {formatDayLabel(checkInDate, 0)} through{' '}
                  {formatDayLabel(checkInDate, parkDays - 1)}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {Array.from({ length: 10 }, (_, idx) => {
                    const n = idx + 1;
                    const active = parkDays === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleParkDaysChange(n)}
                        style={{
                          minWidth: 44,
                          padding: '8px 10px',
                          borderRadius: 9,
                          border: active ? '1.5px solid var(--brand-blue)' : '1px solid #cbd5e1',
                          background: active ? '#eff6ff' : '#ffffff',
                          color: active ? 'var(--brand-blue)' : 'var(--brand-navy)',
                          fontWeight: 700,
                          fontSize: '0.84rem',
                          cursor: 'pointer',
                        }}
                      >
                        {n} {n === 1 ? 'Day' : 'Days'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--brand-navy)', marginBottom: 8 }}>
                  2. Will you be park hopping, or 1 park per day?
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setParkHop(false)}
                    style={{
                      textAlign: 'left',
                      padding: '11px 13px',
                      borderRadius: 10,
                      border: !parkHop ? '1.5px solid var(--brand-blue)' : '1px solid #cbd5e1',
                      background: !parkHop ? '#eff6ff' : '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--brand-navy)' }}>
                      1 Park Per Day
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                      Best single park for each day of your trip
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setParkHop(true);
                      if (selectedParks.length < 2 && resortParks.length >= 2) {
                        setSelectedParks(resortParks.slice(0, 2).map((p) => p.id));
                      }
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '11px 13px',
                      borderRadius: 10,
                      border: parkHop ? '1.5px solid var(--brand-blue)' : '1px solid #cbd5e1',
                      background: parkHop ? '#eff6ff' : '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--brand-navy)' }}>
                      Park Hopping
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                      Pair lighter morning parks with late-closing evening parks
                    </div>
                  </button>
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--brand-navy)', marginBottom: 4 }}>
                  Which parks do you wish to attend?
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748b', marginBottom: 10 }}>
                  {parkHop
                    ? 'Select at least 2 parks to pair across your Park Hopping days.'
                    : 'Select all parks you want included in your optimized plan.'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {resortParks.map((p) => {
                    const checked = selectedParks.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePark(p.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: checked ? '1.5px solid var(--brand-blue)' : '1px solid #cbd5e1',
                          background: checked ? '#eff6ff' : '#ffffff',
                          color: 'var(--brand-navy)',
                          fontWeight: 700,
                          fontSize: '0.83rem',
                          cursor: 'pointer',
                        }}
                      >
                        <span>{p.shortName}</span>
                        <span
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: 6,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: checked ? 'var(--brand-blue)' : '#e2e8f0',
                            color: '#ffffff',
                          }}
                        >
                          {checked && <Check size={13} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {needsDaysPerPark && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 6,
                      marginBottom: 6,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--brand-navy)' }}>
                      How many days at each park?
                    </div>
                    <span
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: totalAllocated === parkDays ? '#dcfce7' : '#e0f2fe',
                        color: totalAllocated === parkDays ? '#15803d' : '#0369a1',
                      }}
                    >
                      {totalAllocated} / {parkDays} days allocated
                    </span>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginBottom: 10 }}>
                    Total can be up to {parkDays} {parkDays === 1 ? 'day' : 'days'}. Any unallocated
                    days will be auto-assigned to the strongest park for that date.
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {resortParks.map((p) => {
                      const count = daysPerPark[p.id] ?? 0;
                      const isIncluded = selectedParks.includes(p.id);
                      const canIncrement = totalAllocated < parkDays;
                      return (
                        <div
                          key={`count-${p.id}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '7px 10px',
                            borderRadius: 8,
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            opacity: isIncluded || count > 0 ? 1 : 0.65,
                          }}
                        >
                          <span style={{ fontWeight: 600, fontSize: '0.83rem', color: 'var(--brand-navy)' }}>
                            {p.shortName}
                          </span>
                          <div className="stepper-controls">
                            <button
                              type="button"
                              className="stepper-btn"
                              disabled={count <= 0}
                              onClick={() => adjustParkCount(p.id, -1)}
                            >
                              -
                            </button>
                            <span className="mono" style={{ minWidth: 20, textAlign: 'center', fontWeight: 700 }}>
                              {count}
                            </span>
                            <button
                              type="button"
                              className="stepper-btn"
                              disabled={!canIncrement}
                              onClick={() => adjustParkCount(p.id, 1)}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--brand-navy)', marginBottom: 4 }}>
                How long do you plan to stay in the parks each day?
              </div>
              <div style={{ fontSize: '0.76rem', color: '#64748b', marginBottom: 10 }}>
                Shorter days pair naturally with compact parks or lighter early-close dates; full days
                maximize late evenings and fireworks.
              </div>

              {/* Quick Apply All */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                  marginBottom: 12,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
                  Set all days:
                </span>
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={`all-${opt.value}`}
                    type="button"
                    onClick={() => setAllDurations(opt.value)}
                    style={{
                      padding: '4px 9px',
                      borderRadius: 999,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      color: 'var(--brand-navy)',
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* All Days on One Screen */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {Array.from({ length: parkDays }, (_, idx) => {
                  const selected = dayDurations[idx] ?? 'rope_drop_to_close';
                  return (
                    <div
                      key={`dur-day-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 9,
                        border: '1px solid #e2e8f0',
                        background: '#ffffff',
                      }}
                    >
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--brand-navy)' }}>
                        Day {idx + 1}{' '}
                        <span style={{ fontWeight: 500, color: '#64748b' }}>
                          • {formatDayLabel(checkInDate, idx)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {DURATION_OPTIONS.map((opt) => {
                          const active = selected === opt.value;
                          return (
                            <button
                              key={`${idx}-${opt.value}`}
                              type="button"
                              onClick={() =>
                                setDayDurations((prev) => {
                                  const next = [...prev];
                                  next[idx] = opt.value;
                                  return next;
                                })
                              }
                              style={{
                                padding: '5px 9px',
                                borderRadius: 7,
                                border: active
                                  ? '1.5px solid var(--brand-blue)'
                                  : '1px solid #cbd5e1',
                                background: active ? '#eff6ff' : '#f8fafc',
                                color: active ? 'var(--brand-blue)' : '#334155',
                                fontSize: '0.73rem',
                                fontWeight: active ? 700 : 500,
                                cursor: 'pointer',
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--brand-navy)', marginBottom: 6 }}>
                  What matters most for your trip?
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                  {PRIORITY_OPTIONS.map((opt) => {
                    const active = tripPriority === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTripPriority(opt.value)}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: 9,
                          border: active ? '1.5px solid var(--brand-blue)' : '1px solid #cbd5e1',
                          background: active ? '#eff6ff' : '#ffffff',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--brand-navy)' }}>
                          {opt.label}
                        </div>
                        <div style={{ fontSize: '0.71rem', color: '#64748b', marginTop: 1 }}>
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--brand-navy)', marginBottom: 6 }}>
                    Line Strategy
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[
                      { val: false, label: 'Standby Only' },
                      { val: true, label: 'Lightning Lane' },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setUseLightningLane(opt.val)}
                        style={{
                          flex: 1,
                          padding: '7px 8px',
                          borderRadius: 8,
                          border:
                            useLightningLane === opt.val
                              ? '1.5px solid var(--brand-blue)'
                              : '1px solid #cbd5e1',
                          background: useLightningLane === opt.val ? '#eff6ff' : '#ffffff',
                          color:
                            useLightningLane === opt.val ? 'var(--brand-blue)' : 'var(--brand-navy)',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--brand-navy)', marginBottom: 6 }}>
                    Early-Close Park Days
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[
                      { val: false, label: 'Prefer full evenings' },
                      { val: true, label: 'OK for lighter waits' },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setOkayWithEarlyClose(opt.val)}
                        style={{
                          flex: 1,
                          padding: '7px 8px',
                          borderRadius: 8,
                          border:
                            okayWithEarlyClose === opt.val
                              ? '1.5px solid var(--brand-blue)'
                              : '1px solid #cbd5e1',
                          background: okayWithEarlyClose === opt.val ? '#eff6ff' : '#ffffff',
                          color:
                            okayWithEarlyClose === opt.val
                              ? 'var(--brand-blue)'
                              : 'var(--brand-navy)',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {hotelName && (
                <div
                  style={{
                    padding: '8px 11px',
                    borderRadius: 8,
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    fontSize: '0.74rem',
                    color: '#166534',
                  }}
                >
                  <strong>Hotel perks factored in ({hotelName}):</strong>{' '}
                  {hasExtendedEvening
                    ? '30-min Early Entry + Deluxe Extended Evening Hours + resort transit speed.'
                    : hasEarlyEntry
                      ? '30-min Early Theme Park Entry + resort transit speed.'
                      : 'Standard park hours & transit.'}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            borderBottomLeftRadius: 16,
            borderBottomRightRadius: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <button
            type="button"
            className="btn-secondary"
            disabled={optimizing}
            onClick={() => (step === 0 ? onClose() : setStep((s) => s - 1))}
            style={{ padding: '7px 13px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            {step > 0 && <ChevronLeft size={14} />}
            {step === 0 ? 'Cancel' : 'Back'}
          </button>

          {step < totalSteps - 1 ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setStep((s) => s + 1)}
              style={{ padding: '7px 15px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              Next
              <ChevronRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              disabled={optimizing}
              onClick={handleFinish}
              style={{ padding: '8px 16px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Sparkles size={14} />
              {optimizing ? 'Building Your Trip…' : 'Build My Optimized Trip'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
