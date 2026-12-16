import React from 'react';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  DollarSign,
  Sparkles,
  Utensils,
  Zap,
} from 'lucide-react';
import { calculateTrip, type CalcInputs, type PaceStyle } from '../utils/calculator';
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
  const results = calculateTrip(inputs);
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
    onChange({
      ...inputs,
      resort: nextResort,
      hotelId: firstHotel.id,
      selectedRestaurantIds: [],
    });
  };

  const toggleRestaurant = (id: string) => {
    const exists = inputs.selectedRestaurantIds.includes(id);
    const next = exists
      ? inputs.selectedRestaurantIds.filter((r) => r !== id)
      : [...inputs.selectedRestaurantIds, id];
    update('selectedRestaurantIds', next);
  };

  const renderRestaurantList = (list: RestaurantOption[], isQuick: boolean) => (
    <div
      style={{
        maxHeight: 195,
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
        const checked = inputs.selectedRestaurantIds.includes(r.id);
        return (
          <label
            key={r.id}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 10,
              padding: '8px 10px',
              borderRadius: 8,
              background: checked ? 'var(--bg-surface)' : 'transparent',
              border: checked ? '1px solid #93c5fd' : '1px solid transparent',
              cursor: 'pointer',
              fontSize: '0.83rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleRestaurant(r.id)}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>{r.name}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                  {r.location} • ${r.adultPrice} adult / ${r.kidPrice} kid
                </div>
              </div>
            </div>

            {inputs.resort === 'wdw' && (
              <span
                className={`tag ${
                  !r.ddpIncluded
                    ? 'tag-rope'
                    : r.ddpCredits === 2
                      ? 'tag-ll'
                      : 'tag-swapped'
                }`}
                style={{ flexShrink: 0 }}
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
          </label>
        );
      })}
    </div>
  );

  const llIncludedCost = results.llMultiCost;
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

          {/* Travel Dates */}
          <div className="form-section">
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
                <input
                  type="date"
                  className="text-input"
                  value={inputs.checkInDate}
                  onChange={(e) => {
                    const nextIn = e.target.value;
                    if (!nextIn) return;
                    let nextOut = inputs.checkOutDate;
                    if (nextOut <= nextIn) {
                      const d = new Date(nextIn + 'T12:00:00');
                      d.setDate(d.getDate() + 4);
                      nextOut = d.toISOString().slice(0, 10);
                    }
                    const diffDays = Math.round(
                      (new Date(nextOut + 'T12:00:00').getTime() -
                        new Date(nextIn + 'T12:00:00').getTime()) /
                        (1000 * 60 * 60 * 24)
                    );
                    const syncedParkDays = Math.min(8, Math.max(1, diffDays || 1));
                    onChange({
                      ...inputs,
                      checkInDate: nextIn,
                      checkOutDate: nextOut,
                      parkDays: syncedParkDays,
                    });
                  }}
                />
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
                <input
                  type="date"
                  className="text-input"
                  min={inputs.checkInDate}
                  value={inputs.checkOutDate}
                  onChange={(e) => {
                    const nextOut = e.target.value;
                    if (!nextOut) return;
                    const diffDays = Math.round(
                      (new Date(nextOut + 'T12:00:00').getTime() -
                        new Date(inputs.checkInDate + 'T12:00:00').getTime()) /
                        (1000 * 60 * 60 * 24)
                    );
                    const syncedParkDays = Math.min(8, Math.max(1, diffDays || 1));
                    onChange({
                      ...inputs,
                      checkOutDate: nextOut,
                      parkDays: syncedParkDays,
                    });
                  }}
                />
              </div>
            </div>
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
                <span className="stepper-label">Kids (3–9)</span>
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

          {/* Hotel */}
          <div className="form-section">
            <label className="field-label" htmlFor="hotel-select">
              <Building2 size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
              Hotel
            </label>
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
                        {h.name} (~${h.baseNightlyRate}/night base)
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginTop: 6 }}>
              Avg. for your dates:{' '}
              <span className="mono">${results.avgHotelNightly}/night</span>
              {results.selectedHotel.earlyEntry ? ' • Includes 30m Early Entry' : ' • No Early Entry'}
              {results.selectedHotel.extendedEvening ? ' • Includes Extended Evening Hours' : ''}
            </div>
          </div>

          {/* Box 1: Quick service must-haves */}
          <div className="form-section">
            <label className="field-label">
              Quick service must-haves ({results.selectedQuickService.length} selected)
            </label>
            {renderRestaurantList(quickServiceOptions, true)}
          </div>

          {/* Box 2: Table Service and Character Dining must-haves */}
          <div className="form-section">
            <label className="field-label">
              Table Service and Character Dining must-haves ({results.selectedTableService.length}{' '}
              selected)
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

            <div className="input-row-2" style={{ marginTop: 10 }}>
              <div className="stepper-box">
                <span className="stepper-label">Quick Service / day</span>
                <div className="stepper-controls">
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.quickServicePerDay <= 0}
                    onClick={() => update('quickServicePerDay', inputs.quickServicePerDay - 1)}
                  >
                    -
                  </button>
                  <span className="mono">{inputs.quickServicePerDay}</span>
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.quickServicePerDay >= 3}
                    onClick={() => update('quickServicePerDay', inputs.quickServicePerDay + 1)}
                  >
                    +
                  </button>
                </div>
              </div>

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

          <div className="form-section">
            <label className="field-label">Park Arrival Pace</label>
            <div className="segmented-group">
              {(
                [
                  { id: 'rope_drop', label: 'Rope Dropper' },
                  { id: 'standard', label: 'Standard' },
                  { id: 'relaxed', label: 'Relaxed' },
                ] as { id: PaceStyle; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`seg-btn ${inputs.pace === p.id ? 'active' : ''}`}
                  onClick={() => update('pace', p.id)}
                >
                  {p.label}
                </button>
              ))}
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
                  Tickets ({inputs.parkDays}d)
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
                  ? '3-Tier Dining Plan vs. Pay Out of Pocket'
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

            {inputs.resort === 'wdw' && results.diningPlanOptions.length > 0 && (
              <div
                style={{
                  background: 'rgba(255,255,255,0.8)',
                  border: '1px solid var(--border-light)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  marginBottom: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  fontSize: '0.78rem',
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase', fontSize: '0.7rem' }}>
                  All 3 Disney Dining Plans ({results.nights} nights)
                </div>
                {results.diningPlanOptions.map((opt) => (
                  <div
                    key={opt.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      fontWeight: results.recommendedDiningName === opt.name ? 700 : 500,
                    }}
                  >
                    <span>
                      {opt.name}{' '}
                      <span style={{ color: opt.fitsCredits ? 'var(--success)' : 'var(--danger)', fontSize: '0.72rem' }}>
                        ({opt.fitsCredits ? 'Fits credits' : 'Exceeds credits'})
                      </span>
                    </span>
                    <span className="mono">
                      ${opt.packageCost.toLocaleString()} pkg
                      {opt.extraCashCost > 0 ? ` → $${opt.effectiveTotal.toLocaleString()} total` : ''}
                    </span>
                  </div>
                ))}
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
                Cost/person: <strong className="mono">${results.llMultiRatePerPersonDay}/day</strong> (
                <span className="mono">${results.llMultiPerPersonTotal}</span> total/person for{' '}
                {results.llRecommendedDayCount} day{results.llRecommendedDayCount === 1 ? '' : 's'})
              </span>
              <span>
                Group total: <strong className="mono">${results.llMultiCost.toLocaleString()}</strong>
              </span>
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
