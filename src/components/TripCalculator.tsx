import React from 'react';
import { ArrowRight, CheckCircle2, DollarSign, Sparkles, Utensils, Zap } from 'lucide-react';
import {
  calculateTrip,
  type CalcInputs,
  type DiningStyle,
  type HotelTier,
  type PaceStyle,
  type SeasonTier,
} from '../utils/calculator';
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

  const update = <K extends keyof CalcInputs>(key: K, value: CalcInputs[K]) => {
    onChange({ ...inputs, [key]: value });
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
          <h1>Disney Trip &amp; Lightning Lane ROI Calculator</h1>
          <p>
            See your realistic total trip cost for Walt Disney World or Disneyland, whether
            Lightning Lane actually saves you enough hours to be worth it, and if the Dining Plan
            pays off.
          </p>
        </div>
      </div>

      <div className="calc-grid">
        {/* Left: Inputs */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <DollarSign size={18} />
              Your Trip Details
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
                  onClick={() => update('resort', r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Party Size</label>
            <div className="input-row-2">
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
          </div>

          <div className="form-section">
            <label className="field-label">Trip Length</label>
            <div className="input-row-2">
              <div className="stepper-box">
                <span className="stepper-label">Park Days</span>
                <div className="stepper-controls">
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.parkDays <= 1}
                    onClick={() => update('parkDays', inputs.parkDays - 1)}
                  >
                    -
                  </button>
                  <span className="mono">{inputs.parkDays}</span>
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

              <div className="stepper-box">
                <span className="stepper-label">Hotel Nights</span>
                <div className="stepper-controls">
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.nights <= 0}
                    onClick={() => update('nights', inputs.nights - 1)}
                  >
                    -
                  </button>
                  <span className="mono">{inputs.nights}</span>
                  <button
                    type="button"
                    className="stepper-btn"
                    disabled={inputs.nights >= 14}
                    onClick={() => update('nights', inputs.nights + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Crowd Season</label>
            <div className="segmented-group">
              {(
                [
                  { id: 'value', label: 'Value / Off-Peak' },
                  { id: 'regular', label: 'Regular' },
                  { id: 'peak', label: 'Peak / Holiday' },
                ] as { id: SeasonTier; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`seg-btn ${inputs.season === s.id ? 'active' : ''}`}
                  onClick={() => update('season', s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Hotel Tier</label>
            <div className="segmented-group">
              {(
                [
                  { id: 'offsite', label: 'Off-Site' },
                  { id: 'value', label: 'Value' },
                  { id: 'moderate', label: 'Moderate' },
                  { id: 'deluxe', label: 'Deluxe' },
                ] as { id: HotelTier; label: string }[]
              ).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className={`seg-btn ${inputs.hotelTier === h.id ? 'active' : ''}`}
                  onClick={() => update('hotelTier', h.id)}
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-section">
            <label className="field-label">Dining Style</label>
            <div className="segmented-group">
              {(
                [
                  { id: 'quick', label: 'Quick Service' },
                  { id: 'mixed', label: 'Mix of Both' },
                  { id: 'table', label: 'Table & Character' },
                ] as { id: DiningStyle; label: string }[]
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`seg-btn ${inputs.diningStyle === d.id ? 'active' : ''}`}
                  onClick={() => update('diningStyle', d.id)}
                >
                  {d.label}
                </button>
              ))}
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
              ~<span className="mono">${results.perPersonPerDay}</span> per person / park day (
              {inputs.adults + inputs.kids} guests, {inputs.parkDays} park days)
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
                  Tickets
                </span>
                <span className="mono">${results.ticketsCost.toLocaleString()}</span>
              </div>
              <div className="legend-item">
                <span>
                  <span className="legend-dot" style={{ background: '#fbbf24' }} />
                  Hotel ({inputs.nights}n)
                </span>
                <span className="mono">${results.hotelCost.toLocaleString()}</span>
              </div>
              <div className="legend-item">
                <span>
                  <span className="legend-dot" style={{ background: '#34d399' }} />
                  Food &amp; Snacks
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
            <p style={{ margin: '0 0 8px', fontSize: '0.88rem', color: 'var(--ink-primary)' }}>
              {results.llReason}
            </p>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
              Multi Pass est:{' '}
              <span className="mono">${results.llMultiCost.toLocaleString()}</span> total • Saves ~
              <span className="mono">{results.hoursSavedPerDay}</span> hrs/day
            </div>
          </div>

          {/* Dining Plan Verdict */}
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
                {inputs.resort === 'wdw' ? 'Disney Dining Plan Check' : 'Food Strategy'}
              </strong>
              <span className="verdict-badge">{results.diningPlanVerdict}</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-primary)' }}>
              {results.diningPlanNote}
            </p>
          </div>

          {/* Conversion CTA */}
          <div className="card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Sparkles size={18} color="var(--brand-blue)" />
              <strong style={{ fontSize: '0.96rem' }}>
                Ready to turn this budget into a real park-day plan?
              </strong>
            </div>
            <ul
              style={{
                margin: '0 0 14px',
                paddingLeft: 18,
                fontSize: '0.84rem',
                color: 'var(--ink-secondary)',
              }}
            >
              <li>Filters rides by your kids&apos; height automatically</li>
              <li>Re-calculates on the fly when rides go down or it rains</li>
              <li>One-time $19 unlock covers every trip &amp; all 6 parks</li>
            </ul>
            <button type="button" className="cta-primary" onClick={onLaunchBuilder}>
              Build My Dynamic Park Plan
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
            Free calculator • No sign-up required
          </div>
        </div>
      </div>
    </div>
  );
};
