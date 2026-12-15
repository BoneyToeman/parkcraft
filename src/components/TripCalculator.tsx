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
import { HOTELS, RESTAURANTS } from '../data/hotelsAndDining';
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
  const resortRestaurants = RESTAURANTS.filter((r) => r.resort === inputs.resort);

  const update = <K extends keyof CalcInputs>(key: K, value: CalcInputs[K]) => {
    onChange({ ...inputs, [key]: value });
  };

  const handleResortChange = (nextResort: ResortId) => {
    const firstHotel = HOTELS.find((h) => h.resort === nextResort)!;
    const defaultRestos =
      nextResort === 'wdw'
        ? ['wdw-chefmickey', 'wdw-ohana']
        : ['dlr-blue-bayou', 'dlr-plaza-inn'];
    onChange({
      ...inputs,
      resort: nextResort,
      hotelId: firstHotel.id,
      selectedRestaurantIds: defaultRestos,
    });
  };

  const toggleRestaurant = (id: string) => {
    const exists = inputs.selectedRestaurantIds.includes(id);
    const next = exists
      ? inputs.selectedRestaurantIds.filter((r) => r !== id)
      : [...inputs.selectedRestaurantIds, id];
    update('selectedRestaurantIds', next);
  };

  const llIncludedCost = results.llVerdict === 'Skip & Rope Drop' ? 0 : results.llMultiCost;
  const total = Math.max(1, results.totalCost);
  const pctTickets = Math.round((results.ticketsCost / total) * 100);
  const pctHotel = Math.round((results.hotelCost / total) * 100);
  const pctFood = Math.round((results.foodCost / total) * 100);
  const pctLL = Math.round((llIncludedCost / total) * 100);

  return (
    <div>
      <div className="section-intro">
        <div>
          <h1>Exact-Date Trip &amp; Dining Plan Calculator</h1>
          <p>
            Pick your exact travel dates, specific Disney hotel, and actual restaurants to see
            date-accurate pricing, Lightning Lane ROI, and whether the Dining Plan saves you money.
          </p>
        </div>
      </div>

      <div className="calc-grid">
        {/* Left: Exact Inputs */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <DollarSign size={18} />
              Your Exact Trip Setup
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

          {/* Exact Dates */}
          <div className="form-section">
            <label className="field-label">
              <CalendarDays size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
              Exact Travel Dates ({results.dateSummaryLabel})
            </label>
            <div className="input-row-2">
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', display: 'block', marginBottom: 4 }}>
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
                    onChange({ ...inputs, checkInDate: nextIn, checkOutDate: nextOut });
                  }}
                />
              </div>
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', display: 'block', marginBottom: 4 }}>
                  Check-Out
                </span>
                <input
                  type="date"
                  className="text-input"
                  min={inputs.checkInDate}
                  value={inputs.checkOutDate}
                  onChange={(e) => update('checkOutDate', e.target.value)}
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

          {/* Exact Hotel */}
          <div className="form-section">
            <label className="field-label" htmlFor="exact-hotel-select">
              <Building2 size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
              Exact Hotel
            </label>
            <select
              id="exact-hotel-select"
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

          {/* Exact Restaurant Plan */}
          <div className="form-section">
            <label className="field-label">
              Exact Table-Service &amp; Character Restaurants ({inputs.selectedRestaurantIds.length}{' '}
              selected)
            </label>
            <div
              style={{
                maxHeight: 245,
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
              {resortRestaurants.map((r) => {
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
                      border: checked
                        ? '1px solid #93c5fd'
                        : '1px solid transparent',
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
                          : r.ddpCredits === 2
                            ? 'DDP: 2 Credits'
                            : 'DDP: 1 Credit'}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>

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
                  Exact Food Plan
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

          {/* Exact Dining Plan Verdict */}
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
                {inputs.resort === 'wdw' ? 'Disney Dining Plan vs. Your Restaurants' : 'Exact Food Breakdown'}
              </strong>
              <span className="verdict-badge">{results.diningPlanVerdict}</span>
            </div>
            <p style={{ margin: '0 0 8px', fontSize: '0.86rem', color: 'var(--ink-primary)' }}>
              {results.diningPlanNote}
            </p>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Table Service: <span className="mono">${results.tableServiceCashCost.toLocaleString()}</span> •
              Quick Service: <span className="mono">${results.quickServiceCashCost.toLocaleString()}</span> •
              Snacks: <span className="mono">${results.snacksCashCost.toLocaleString()}</span>
            </div>
          </div>

          {/* Lightning Lane Verdict */}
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
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Multi Pass est:{' '}
              <span className="mono">${results.llMultiCost.toLocaleString()}</span> total • Saves ~
              <span className="mono">{results.hoursSavedPerDay}</span> hrs/day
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
            Exact date, hotel &amp; restaurant calculations • No sign-up required
          </div>
        </div>
      </div>
    </div>
  );
};
