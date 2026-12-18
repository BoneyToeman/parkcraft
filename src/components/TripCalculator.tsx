import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Plus,
  Sparkles,
  Utensils,
  Zap,
} from 'lucide-react';
import { calculateTrip, type CalcInputs } from '../utils/calculator';
import { HOTELS, RESTAURANTS, type RestaurantOption } from '../data/hotelsAndDining';
import type { ResortId } from '../data/parks';

interface TripCalculatorProps {
  inputs: CalcInputs;
  onChange: (next: CalcInputs) => void;
  onLaunchBuilder: () => void;
}

export const TripCalculator: React.FC<TripCalculatorProps> = ({
  inputs,
  onChange,
  onLaunchBuilder,
}) => {
  const todayIso = (() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  })();
  const calendarRef = useRef<HTMLDivElement>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarStep, setCalendarStep] = useState<'checkin' | 'checkout'>('checkin');
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const base = inputs.checkInDate >= todayIso ? inputs.checkInDate : todayIso;
    const [y, m] = base.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1);
  });

  useEffect(() => {
    if (!calendarOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (calendarRef.current && !calendarRef.current.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [calendarOpen]);

  const [showSplitStay, setShowSplitStay] = useState<boolean>(
    () => Boolean(inputs.hotelByNight && Object.keys(inputs.hotelByNight).length > 0)
  );
  const results = useMemo(() => calculateTrip(inputs), [inputs]);
  const resortHotels = HOTELS.filter((h) => h.resort === inputs.resort);
  const quickServiceOptions = RESTAURANTS.filter(
    (r) => r.resort === inputs.resort && r.category === 'quick'
  );
  const tableServiceOptions = RESTAURANTS.filter(
    (r) => r.resort === inputs.resort && r.category === 'table'
  );

  const update = <K extends keyof CalcInputs>(key: K, value: CalcInputs[K]) => {
    onChange({ ...inputs, [key]: value });
  };

  const handleResortChange = (nextResort: ResortId) => {
    const firstHotel = HOTELS.find((h) => h.resort === nextResort)!;
    setShowSplitStay(false);
    onChange({
      ...inputs,
      resort: nextResort,
      hotelId: firstHotel.id,
      hotelByNight: undefined,
      restaurantCounts: {},
    });
  };

  const getCount = (id: string) => Math.max(0, inputs.restaurantCounts?.[id] ?? 0);

  const setRestaurantCount = (id: string, nextCount: number) => {
    const nextCounts = { ...(inputs.restaurantCounts ?? {}) };
    if (nextCount <= 0) {
      delete nextCounts[id];
    } else {
      nextCounts[id] = Math.min(10, nextCount);
    }
    update('restaurantCounts', nextCounts);
  };

  const totalQuickVisits = quickServiceOptions.reduce((sum, r) => sum + getCount(r.id), 0);
  const totalTableVisits = tableServiceOptions.reduce((sum, r) => sum + getCount(r.id), 0);

  const renderRestaurantList = (list: RestaurantOption[], isQuick: boolean) => (
    <div
      style={{
        maxHeight: 205,
        overflowY: 'auto',
        border: '1px solid var(--border-light)',
        borderRadius: 'var(--radius-sm)',
        padding: 8,
        background: 'var(--bg-page)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      {list.map((r) => {
        const count = getCount(r.id);
        const checked = count > 0;
        return (
          <div
            key={r.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '8px 10px',
              borderRadius: 8,
              background: checked ? 'var(--bg-surface)' : 'transparent',
              border: checked ? '1px solid #93c5fd' : '1px solid transparent',
              fontSize: '0.83rem',
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
                cursor: 'pointer',
                flex: 1,
              }}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => setRestaurantCount(r.id, checked ? 0 : 1)}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>{r.name}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                  {r.location} • ${r.adultPrice} adult / ${r.kidPrice} kid
                </div>
              </div>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {checked && (
                <div className="stepper-controls" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="stepper-btn"
                    style={{ width: 24, height: 24, fontSize: '0.8rem' }}
                    onClick={() => setRestaurantCount(r.id, count - 1)}
                    aria-label={`Decrease visits to ${r.name}`}
                  >
                    -
                  </button>
                  <span className="mono" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                    {count}×
                  </span>
                  <button
                    type="button"
                    className="stepper-btn"
                    style={{ width: 24, height: 24, fontSize: '0.8rem' }}
                    disabled={count >= 10}
                    onClick={() => setRestaurantCount(r.id, count + 1)}
                    aria-label={`Increase visits to ${r.name}`}
                  >
                    +
                  </button>
                </div>
              )}

              {inputs.resort === 'wdw' && (
                <span
                  className={`tag ${
                    !r.ddpIncluded
                      ? 'tag-rope'
                      : r.ddpCredits === 2
                        ? 'tag-ll'
                        : 'tag-swapped'
                  }`}
                >
                  {!r.ddpIncluded
                    ? 'Not on DDP'
                    : isQuick
                      ? 'DDP: 1 QS Credit'
                      : r.ddpCredits === 2
                        ? 'DDP: 2 Credits'
                        : 'DDP: 1 Credit'}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  const llIncludedCost = results.llMultiCost + results.llSingleCost;
  const total = Math.max(1, results.totalCost);
  const pctTickets = Math.round((results.ticketsCost / total) * 100);
  const pctHotel = Math.round((results.hotelCost / total) * 100);
  const pctFood = Math.round((results.foodCost / total) * 100);
  const pctLL = Math.round((llIncludedCost / total) * 100);

  return (
    <div>
      <div className="section-intro">
        <div>
          <h1>Trip &amp; Dining Plan Calculator</h1>
          <p>
            Choose your travel dates, Disney hotel, and dining must-haves to see date-accurate
            pricing, Lightning Lane ROI, and how the Dining Plan compares to paying out of pocket.
          </p>
        </div>
      </div>

      <div className="calc-grid">
        {/* Left: Trip Inputs */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <DollarSign size={18} />
              Your Trip Setup
            </h2>
          </div>

          <div className="form-section">
            <label className="field-label">Resort</label>
            <div className="segmented-group">
              {(
                [
                  { id: 'wdw', label: 'Walt Disney World (FL)' },
                  { id: 'dlr', label: 'Disneyland Resort (CA)' },
                ] as { id: ResortId; label: string }[]
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`seg-btn ${inputs.resort === r.id ? 'active' : ''}`}
                  onClick={() => handleResortChange(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* Travel Dates (2-step Check-In -> Check-Out Calendar) */}
          <div className="form-section" ref={calendarRef} style={{ position: 'relative' }}>
            <label className="field-label">
              <CalendarDays size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
              Travel Dates ({results.dateSummaryLabel})
            </label>
            <div className="input-row-2">
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--ink-muted)',
                    display: 'block',
                    marginBottom: 4,
                  }}
                >
                  Check-In
                </span>
                <button
                  type="button"
                  className="text-input"
                  style={{
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    borderColor:
                      calendarOpen && calendarStep === 'checkin'
                        ? 'var(--brand-blue)'
                        : undefined,
                    background:
                      calendarOpen && calendarStep === 'checkin' ? '#eff6ff' : undefined,
                  }}
                  onClick={() => {
                    const base = inputs.checkInDate >= todayIso ? inputs.checkInDate : todayIso;
                    const [y, m] = base.split('-').map(Number);
                    setViewMonth(new Date(y, (m || 1) - 1, 1));
                    setCalendarStep('checkin');
                    setCalendarOpen(true);
                  }}
                >
                  <span>
                    {new Date(inputs.checkInDate + 'T12:00:00').toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                  <CalendarDays size={14} color="var(--brand-blue)" />
                </button>
              </div>
              <div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--ink-muted)',
                    display: 'block',
                    marginBottom: 4,
                  }}
                >
                  Check-Out
                </span>
                <button
                  type="button"
                  className="text-input"
                  style={{
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    borderColor:
                      calendarOpen && calendarStep === 'checkout'
                        ? 'var(--brand-blue)'
                        : undefined,
                    background:
                      calendarOpen && calendarStep === 'checkout' ? '#eff6ff' : undefined,
                  }}
                  onClick={() => {
                    const base =
                      inputs.checkOutDate >= todayIso
                        ? inputs.checkOutDate
                        : inputs.checkInDate >= todayIso
                          ? inputs.checkInDate
                          : todayIso;
                    const [y, m] = base.split('-').map(Number);
                    setViewMonth(new Date(y, (m || 1) - 1, 1));
                    setCalendarStep('checkout');
                    setCalendarOpen(true);
                  }}
                >
                  <span>
                    {new Date(inputs.checkOutDate + 'T12:00:00').toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                  <CalendarDays size={14} color="var(--brand-blue)" />
                </button>
              </div>
            </div>

            {calendarOpen && (() => {
              const year = viewMonth.getFullYear();
              const month = viewMonth.getMonth();
              const firstDayOfWeek = new Date(year, month, 1).getDay();
              const daysInMonth = new Date(year, month + 1, 0).getDate();
              const monthLabel = viewMonth.toLocaleDateString('en-US', {
                month: 'long',
                year: 'numeric',
              });
              const [tY, tM] = todayIso.split('-').map(Number);
              const isCurrentOrPastMonth = year < tY || (year === tY && month <= tM - 1);

              const cells: Array<{ iso: string; day: number } | null> = [];
              for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
              for (let d = 1; d <= daysInMonth; d++) {
                const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                cells.push({ iso, day: d });
              }

              const addDaysLocalIso = (baseIso: string, addDays: number): string => {
                const [by, bm, bd] = baseIso.split('-').map(Number);
                const dt = new Date(by, (bm || 1) - 1, (bd || 1) + addDays);
                return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
              };

              const handlePickDate = (pickedIso: string) => {
                if (pickedIso < todayIso) return;
                if (calendarStep === 'checkin') {
                  let nextOut = inputs.checkOutDate;
                  if (nextOut <= pickedIso) {
                    nextOut = addDaysLocalIso(pickedIso, 4);
                  }
                  const diffDays = Math.round(
                    (new Date(nextOut + 'T12:00:00').getTime() -
                      new Date(pickedIso + 'T12:00:00').getTime()) /
                      (1000 * 60 * 60 * 24)
                  );
                  onChange({
                    ...inputs,
                    checkInDate: pickedIso,
                    checkOutDate: nextOut,
                    parkDays: Math.min(10, Math.max(1, diffDays || 1)),
                  });
                  setCalendarStep('checkout');
                } else {
                  if (pickedIso <= inputs.checkInDate) {
                    // If user taps an earlier/same date while on Check-Out, treat it as new Check-In
                    const nextOut = addDaysLocalIso(pickedIso, 4);
                    onChange({
                      ...inputs,
                      checkInDate: pickedIso,
                      checkOutDate: nextOut,
                      parkDays: 4,
                    });
                    setCalendarStep('checkout');
                    return;
                  }
                  const diffDays = Math.round(
                    (new Date(pickedIso + 'T12:00:00').getTime() -
                      new Date(inputs.checkInDate + 'T12:00:00').getTime()) /
                      (1000 * 60 * 60 * 24)
                  );
                  onChange({
                    ...inputs,
                    checkOutDate: pickedIso,
                    parkDays: Math.min(10, Math.max(1, diffDays || 1)),
                  });
                  setCalendarOpen(false);
                }
              };

              return (
                <div
                  style={{
                    marginTop: 8,
                    padding: 12,
                    borderRadius: 12,
                    background: '#fff',
                    border: '1px solid var(--border-light)',
                    boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                    zIndex: 30,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                    }}
                  >
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={isCurrentOrPastMonth}
                      onClick={() => setViewMonth(new Date(year, month - 1, 1))}
                      aria-label="Previous month"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--brand-navy)' }}>
                        {monthLabel}
                      </div>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--brand-blue)' }}>
                        {calendarStep === 'checkin'
                          ? 'Step 1: Select Check-In Date'
                          : 'Step 2: Select Check-Out Date'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setViewMonth(new Date(year, month + 1, 1))}
                      aria-label="Next month"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7, 1fr)',
                      gap: 4,
                      textAlign: 'center',
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      color: 'var(--ink-muted)',
                      marginBottom: 4,
                    }}
                  >
                    {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((wd) => (
                      <span key={wd}>{wd}</span>
                    ))}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7, 1fr)',
                      gap: 4,
                    }}
                  >
                    {cells.map((cell, cIdx) => {
                      if (!cell) return <span key={`empty-${cIdx}`} />;
                      const isPast = cell.iso < todayIso;
                      const isCheckIn = cell.iso === inputs.checkInDate;
                      const isCheckOut = cell.iso === inputs.checkOutDate;
                      const isInRange =
                        cell.iso > inputs.checkInDate && cell.iso < inputs.checkOutDate;

                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={isPast}
                          onClick={() => handlePickDate(cell.iso)}
                          style={{
                            padding: '6px 0',
                            borderRadius: 7,
                            border:
                              isCheckIn || isCheckOut
                                ? '1px solid var(--brand-blue)'
                                : '1px solid transparent',
                            background:
                              isCheckIn || isCheckOut
                                ? 'var(--brand-blue)'
                                : isInRange
                                  ? '#dbeafe'
                                  : 'transparent',
                            color: isPast
                              ? '#cbd5e1'
                              : isCheckIn || isCheckOut
                                ? '#fff'
                                : 'var(--ink-primary)',
                            fontWeight: isCheckIn || isCheckOut ? 700 : 500,
                            fontSize: '0.8rem',
                            cursor: isPast ? 'not-allowed' : 'pointer',
                          }}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      marginTop: 8,
                      display: 'flex',
                      justifyContent: 'flex-end',
                    }}
                  >
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setCalendarOpen(false)}
                    >
                      Done
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Party & Park Days */}
          <div className="form-section">
            <label className="field-label">Party Size &amp; Park Days</label>
            <div className="input-row-2" style={{ marginBottom: 10 }}>
              <div className="stepper-box">
                <span className="stepper-label">Adults (10+)</span>
                <div className="stepper-controls">
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.adults <= 1}
                    onClick={() => update('adults', inputs.adults - 1)}
                  >
                    -
                  </button>
                  <span className="mono">{inputs.adults}</span>
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.adults >= 10}
                    onClick={() => update('adults', inputs.adults + 1)}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="stepper-box">
                <div>
                  <span className="stepper-label" style={{ display: 'block' }}>
                    Kids (3–9)
                  </span>
                  {inputs.resort === 'wdw' && (() => {
                    const checkInYear = Number(inputs.checkInDate.slice(0, 4) || 2026);
                    const isOffsite = results.selectedHotel.tier === 'Off-Site';
                    if (isOffsite) {
                      return (
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                          No Dining Plan (off-site)
                        </span>
                      );
                    }
                    if (checkInYear >= 2027) {
                      return (
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                          Child DDP rate applies in 2027+
                        </span>
                      );
                    }
                    return (
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--success)' }}>
                        Free on 2026 Dining Plans
                      </span>
                    );
                  })()}
                </div>
                <div className="stepper-controls">
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.kids <= 0}
                    onClick={() => update('kids', inputs.kids - 1)}
                  >
                    -
                  </button>
                  <span className="mono">{inputs.kids}</span>
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.kids >= 10}
                    onClick={() => update('kids', inputs.kids + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="stepper-box">
              <span className="stepper-label">Theme Park Ticket Days</span>
              <div className="stepper-controls">
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={inputs.parkDays <= 1}
                  onClick={() => update('parkDays', inputs.parkDays - 1)}
                >
                  -
                </button>
                <span className="mono">{inputs.parkDays} days</span>
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={inputs.parkDays >= 10}
                  onClick={() => update('parkDays', inputs.parkDays + 1)}
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Hotel + Split-Stay Calendar */}
          <div className="form-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <label className="field-label" htmlFor="hotel-select" style={{ marginBottom: 0 }}>
                <Building2 size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                Hotel
              </label>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  if (showSplitStay) {
                    setShowSplitStay(false);
                    update('hotelByNight', undefined);
                  } else {
                    setShowSplitStay(true);
                  }
                }}
              >
                <Plus size={12} />
                {showSplitStay ? 'Use 1 Hotel' : 'Add another hotel'}
              </button>
            </div>

            <select
              id="hotel-select"
              className="select-input"
              value={results.selectedHotel.id}
              onChange={(e) => update('hotelId', e.target.value)}
            >
              {(['Deluxe', 'Moderate', 'Value', 'Off-Site'] as const).map((tier) => {
                const group = resortHotels.filter((h) => h.tier === tier);
                if (group.length === 0) return null;
                return (
                  <optgroup key={tier} label={`${tier} Resorts`}>
                    {group.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>

            {showSplitStay && (
              <div
                style={{
                  marginTop: 10,
                  padding: 10,
                  borderRadius: 10,
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-page)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
                  Split-Stay Nightly Hotel Calendar
                </div>
                {Array.from({ length: results.nights }, (_, nightIdx) => {
                  const [y, m, d] = inputs.checkInDate.split('-').map(Number);
                  const dt = new Date(y, (m || 1) - 1, (d || 1) + nightIdx);
                  const dateLabel = dt.toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  });
                  const nightHotelId = inputs.hotelByNight?.[nightIdx] ?? results.selectedHotel.id;
                  return (
                    <div
                      key={nightIdx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '105px 1fr',
                        gap: 8,
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                        Night {nightIdx + 1} • {dateLabel}
                      </span>
                      <select
                        className="select-input"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        value={nightHotelId}
                        onChange={(e) => {
                          const nextMap = { ...(inputs.hotelByNight ?? {}), [nightIdx]: e.target.value };
                          update('hotelByNight', nextMap);
                        }}
                      >
                        {resortHotels.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 6 }}>
              Avg. for your dates:{' '}
              <span className="mono">${results.avgHotelNightly}/night</span>
              {!showSplitStay && (
                <>
                  {results.selectedHotel.earlyEntry
                    ? ' • Includes 30m Early Entry'
                    : results.selectedHotel.dlrLightningLanePerk
                      ? ' • Includes 1 LL Multi Pass entry/stay (no Early Entry)'
                      : ' • No Early Entry'}
                  {results.selectedHotel.extendedEvening ? ' • Includes Extended Evening Hours' : ''}
                </>
              )}
            </div>
          </div>

          {/* Box 1: Quick service must-haves */}
          <div className="form-section">
            <label className="field-label">
              Quick service must-haves ({totalQuickVisits} visit{totalQuickVisits === 1 ? '' : 's'})
            </label>
            {renderRestaurantList(quickServiceOptions, true)}
          </div>

          {/* Box 2: Table Service and Character Dining must-haves */}
          <div className="form-section">
            <label className="field-label">
              Table Service and Character Dining must-haves ({totalTableVisits} visit
              {totalTableVisits === 1 ? '' : 's'})
            </label>
            {renderRestaurantList(tableServiceOptions, false)}

            {results.tooManyRestaurantsReason && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: 9,
                  padding: '9px 11px',
                  marginTop: 10,
                  color: '#991b1b',
                  fontSize: '0.81rem',
                }}
              >
                <span
                  aria-label="Warning"
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: '#dc2626',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    display: 'inline-grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  !
                </span>
                <span>{results.tooManyRestaurantsReason}</span>
              </div>
            )}

            <div style={{ marginTop: 10 }}>
              <div className="stepper-box">
                <span className="stepper-label">Snacks / day</span>
                <div className="stepper-controls">
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.snacksPerDay <= 0}
                    onClick={() => update('snacksPerDay', inputs.snacksPerDay - 1)}
                  >
                    -
                  </button>
                  <span className="mono">{inputs.snacksPerDay}</span>
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.snacksPerDay >= 4}
                    onClick={() => update('snacksPerDay', inputs.snacksPerDay + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Results */}
        <div>
          <div className="total-hero">
            <div className="total-hero-label">Estimated Total Trip Budget</div>
            <div className="total-hero-amount">${results.totalCost.toLocaleString()}</div>
            <div className="total-hero-sub">
              ~<span className="mono">${results.perPersonPerDay}</span> per person / park day •{' '}
              {results.dateSummaryLabel}
            </div>

            <div className="breakdown-bar" aria-hidden="true">
              <div style={{ width: `${pctTickets}%`, background: '#60a5fa' }} />
              <div style={{ width: `${pctHotel}%`, background: '#fbbf24' }} />
              <div style={{ width: `${pctFood}%`, background: '#34d399' }} />
              <div style={{ width: `${pctLL}%`, background: '#f472b6' }} />
            </div>

            <div className="breakdown-legend">
              <div className="legend-item">
                <span>
                  <span className="legend-dot" style={{ background: '#60a5fa' }} />
                  Tickets ({inputs.parkDays}d{results.parkHopEnabled ? ` + Park Hop +$${results.parkHopTicketAddOn.toLocaleString()}` : ''}{results.specialEventCost > 0 ? ` + Special Event +$${results.specialEventCost.toLocaleString()}` : ''})
                </span>
                <span className="mono">${results.ticketsCost.toLocaleString()}</span>
              </div>
              <div className="legend-item">
                <span>
                  <span className="legend-dot" style={{ background: '#fbbf24' }} />
                  Hotel ({results.nights}n)
                </span>
                <span className="mono">${results.hotelCost.toLocaleString()}</span>
              </div>
              <div className="legend-item">
                <span>
                  <span className="legend-dot" style={{ background: '#34d399' }} />
                  Food Plan (Cash)
                </span>
                <span className="mono">${results.foodCost.toLocaleString()}</span>
              </div>
              <div className="legend-item">
                <span>
                  <span className="legend-dot" style={{ background: '#f472b6' }} />
                  Lightning Lane
                </span>
                <span className="mono">${llIncludedCost.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Side-by-Side Dining Plan vs. Pay-Out-of-Pocket Comparison */}
          <div
            className={`verdict-box ${
              results.diningPlanVerdict === 'Worth It'
                ? 'worth-it'
                : results.diningPlanVerdict === 'Close Call'
                  ? 'selective'
                  : 'skip'
            }`}
          >
            <div className="verdict-header">
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Utensils size={16} />
                {inputs.resort === 'wdw'
                  ? 'Dining Plan vs. Pay Out of Pocket'
                  : 'Dining & Food Breakdown'}
              </strong>
              <span className="verdict-badge">{results.diningPlanVerdict}</span>
            </div>

            {results.tooManyRestaurantsReason && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: 10,
                  padding: '10px 12px',
                  marginBottom: 10,
                  color: '#991b1b',
                  fontSize: '0.83rem',
                }}
              >
                <span
                  aria-label="Warning"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: '#dc2626',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.85rem',
                    display: 'inline-grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  !
                </span>
                <div>
                  <strong>Too many restaurants for Dining Plan limits:</strong>{' '}
                  {results.tooManyRestaurantsReason}
                </div>
              </div>
            )}

            {/* Side-by-side totals */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: inputs.resort === 'wdw' ? '1fr 1fr' : '1fr',
                gap: 10,
                margin: '10px 0',
              }}
            >
              <div
                style={{
                  background: 'rgba(255,255,255,0.85)',
                  border: '1px solid var(--border-light)',
                  borderRadius: 8,
                  padding: '10px 12px',
                }}
              >
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
                  Pay Out of Pocket Total
                </div>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                  ${results.foodCost.toLocaleString()}
                </div>
              </div>

              {inputs.resort === 'wdw' && (
                <div
                  style={{
                    background: 'rgba(255,255,255,0.85)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 8,
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
                    Recommended: {results.recommendedDiningName}
                  </div>
                  <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
                    ${results.recommendedDiningEffectiveTotal.toLocaleString()}
                  </div>
                  {results.recommendedDiningName !== 'Pay Out of Pocket' && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                      Package: ${results.recommendedDiningPackageCost.toLocaleString()}
                    </div>
                  )}
                </div>
              )}
            </div>

            <p style={{ margin: '0 0 8px', fontSize: '0.86rem', color: 'var(--ink-primary)' }}>
              {results.diningPlanNote}
            </p>

            {results.premiumTierReason && (
              <div
                style={{
                  background: 'rgba(255,255,255,0.75)',
                  border: '1px solid var(--border-light)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  marginBottom: 8,
                  fontSize: '0.81rem',
                  color: 'var(--ink-primary)',
                }}
              >
                {results.premiumTierReason}
              </div>
            )}

            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Table Service: <span className="mono">${results.tableServiceCashCost.toLocaleString()}</span> •
              Quick Service: <span className="mono">${results.quickServiceCashCost.toLocaleString()}</span> •
              Snacks: <span className="mono">${results.snacksCashCost.toLocaleString()}</span>
            </div>
          </div>

          {/* Lightning Lane Verdict with Cost / Person */}
          <div
            className={`verdict-box ${
              results.llVerdict === 'Worth It'
                ? 'worth-it'
                : results.llVerdict === 'Selective Only'
                  ? 'selective'
                  : 'skip'
            }`}
          >
            <div className="verdict-header">
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Zap size={16} />
                Lightning Lane ROI
              </strong>
              <span className="verdict-badge">{results.llVerdict}</span>
            </div>
            <p style={{ margin: '0 0 8px', fontSize: '0.86rem', color: 'var(--ink-primary)' }}>
              {results.llReason}
            </p>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
              <span>
                LL Multi Pass: <strong className="mono">${results.llMultiRatePerPersonDay}/person/day</strong> (
                <span className="mono">${results.llMultiPerPersonTotal}</span> total/person for{' '}
                {results.llRecommendedDayCount} day{results.llRecommendedDayCount === 1 ? '' : 's'})
              </span>
              <span>
                Group total: <strong className="mono">${(results.llMultiCost + results.llSingleCost).toLocaleString()}</strong>
              </span>
              {results.llSingleCost > 0 && (
                <span style={{ width: '100%', color: 'var(--brand-navy)', fontWeight: 600 }}>
                  Single Pass (${results.llSingleCost.toLocaleString()}): {results.llSingleDetails.join(' • ')}
                </span>
              )}
              {results.parkHopEnabled && (
                <span style={{ width: '100%', color: 'var(--brand-navy)', fontWeight: 600 }}>
                  Park Hop active ({results.parkHopDays.join(' • ')}) — includes +${results.parkHopTicketAddOn.toLocaleString()} Park Hopper ticket add-on (Multi Pass works across hopped parks at no extra fee).
                </span>
              )}
            </div>
          </div>

          {/* Switch to Planner CTA */}
          <div className="card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Sparkles size={18} color="var(--brand-blue)" />
              <strong style={{ fontSize: '0.96rem' }}>
                Apply these settings to your Dynamic Park Plan
              </strong>
            </div>
            <button type="button" className="cta-primary" onClick={onLaunchBuilder}>
              Back to Dynamic Park Planner
              <ArrowRight size={17} />
            </button>
          </div>

          <div
            style={{
              marginTop: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              fontSize: '0.78rem',
              color: 'var(--ink-muted)',
            }}
          >
            <CheckCircle2 size={14} />
            Date, hotel &amp; restaurant calculations • No sign-up required
          </div>
        </div>
      </div>
    </div>
  );
};
