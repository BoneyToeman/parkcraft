import React from 'react';
import { CheckCircle2, ExternalLink, Lock, Sparkles, X } from 'lucide-react';

interface UnlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDemoUnlock: () => void;
}

const STRIPE_PAYMENT_LINK = import.meta.env.VITE_STRIPE_PAYMENT_LINK as string | undefined;

export const UnlockModal: React.FC<UnlockModalProps> = ({
  isOpen,
  onClose,
  onDemoUnlock,
}) => {
  if (!isOpen) return null;

  const hasStripeLink = Boolean(STRIPE_PAYMENT_LINK && STRIPE_PAYMENT_LINK.trim().length > 0);

  const handleCheckout = () => {
    if (hasStripeLink && STRIPE_PAYMENT_LINK) {
      window.location.href = STRIPE_PAYMENT_LINK.trim();
    } else {
      onDemoUnlock();
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="unlock-title">
      <div className="modal-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 14,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.78rem',
              fontWeight: 700,
              color: 'var(--brand-blue)',
              background: 'var(--brand-blue-soft)',
              padding: '4px 10px',
              borderRadius: 999,
            }}
          >
            <Sparkles size={13} />
            ParkCraft Pro
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <h2 id="unlock-title" style={{ fontSize: '1.5rem', marginBottom: 6 }}>
          One-Time Unlock — $19
        </h2>
        <p style={{ margin: '0 0 16px', fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
          Pay once, plan forever. Covers both Walt Disney World &amp; Disneyland across all future
          trips—no subscriptions or per-trip fees.
        </p>

        <ul
          style={{
            listStyle: 'none',
            padding: 0,
            margin: '0 0 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            fontSize: '0.88rem',
          }}
        >
          {[
            'Full-day dynamic itineraries for all 6 WDW & Disneyland parks',
            'Unlimited "Ride Down" swaps, automatic weather routing & +15/+30/+60m live time-shifts',
            'Printable & mobile-ready PDF park-day cheat sheet',
            'Custom dining reservation & break insertion',
          ].map((feat) => (
            <li key={feat} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={16} color="var(--success)" style={{ flexShrink: 0 }} />
              <span>{feat}</span>
            </li>
          ))}
        </ul>

        <button type="button" className="cta-primary" onClick={handleCheckout}>
          {hasStripeLink ? (
            <>
              <ExternalLink size={15} />
              Continue to Stripe Checkout — $19
            </>
          ) : (
            <>
              <Lock size={15} />
              Complete $19 Unlock (Demo Mode)
            </>
          )}
        </button>

        {!hasStripeLink && (
          <p
            style={{
              margin: '12px 0 0',
              fontSize: '0.76rem',
              color: 'var(--ink-muted)',
              textAlign: 'center',
            }}
          >
            Set <code>VITE_STRIPE_PAYMENT_LINK</code> in Vercel/Netlify to switch this button to
            your live Stripe Payment Link.
          </p>
        )}
      </div>
    </div>
  );
};
