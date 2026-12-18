import { useEffect, useState } from 'react';
import { Calculator, CalendarRange, Castle, Check, Lock } from 'lucide-react';
import { TripCalculator } from './components/TripCalculator';
import { DynamicItinerary } from './components/DynamicItinerary';
import { UnlockModal } from './components/UnlockModal';
import { type CalcInputs } from './utils/calculator';
import { applySharedTripFromUrl } from './utils/liveOperations';

type ActiveTab = 'itinerary' | 'calculator';

const DEFAULT_INPUTS: CalcInputs = {
  resort: 'wdw',
  adults: 2,
  kids: 2,
  checkInDate: '2027-03-20',
  checkOutDate: '2027-03-25',
  parkDays: 4,
  hotelId: 'wdw-caribbean',
  restaurantCounts: {},
  snacksPerDay: 1,
  pace: 'rope_drop',
};

export function App() {
  useState(() => applySharedTripFromUrl());
  const [activeTab, setActiveTab] = useState<ActiveTab>('itinerary');
  const [isPro, setIsPro] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('unlocked') === 'true' || params.has('session_id')) {
        localStorage.setItem('parkcraft_pro', 'true');
        params.delete('unlocked');
        params.delete('session_id');
        const cleanQuery = params.toString();
        const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        return true;
      }
      return localStorage.getItem('parkcraft_pro') === 'true';
    } catch {
      return false;
    }
  });
  const [showUnlockModal, setShowUnlockModal] = useState(false);

  const [calcInputs, setCalcInputs] = useState<CalcInputs>(() => {
    try {
      const saved = localStorage.getItem('parkcraft_trip_inputs');
      if (!saved) return DEFAULT_INPUTS;
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_INPUTS,
        ...parsed,
        restaurantCounts: parsed.restaurantCounts ?? {},
      };
    } catch {
      return DEFAULT_INPUTS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('parkcraft_trip_inputs', JSON.stringify(calcInputs));
    } catch {
      // ignore storage errors
    }
  }, [calcInputs]);

  const handleDemoUnlock = () => {
    setIsPro(true);
    try {
      localStorage.setItem('parkcraft_pro', 'true');
    } catch {
      // ignore storage errors
    }
  };

  const selectedRestaurantIds = Object.entries(calcInputs.restaurantCounts ?? {})
    .filter(([, count]) => count > 0)
    .map(([id]) => id);

  return (
    <div>
      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <div className="brand-mark">
              <Castle size={20} />
            </div>
            <div className="brand-text">
              <span className="brand-name">ParkCraft</span>
              <span className="brand-tag">WDW &amp; Disneyland Planner</span>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Primary sections">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'itinerary' ? 'active' : ''}`}
              onClick={() => setActiveTab('itinerary')}
            >
              <CalendarRange size={16} />
              Dynamic Planner
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'calculator' ? 'active' : ''}`}
              onClick={() => setActiveTab('calculator')}
            >
              <Calculator size={16} />
              Trip &amp; Dining Calculator
            </button>
          </nav>

          <button
            type="button"
            className={`pro-pill-btn ${isPro ? 'unlocked' : ''}`}
            onClick={() => {
              if (!isPro) setShowUnlockModal(true);
            }}
          >
            {isPro ? (
              <>
                <Check size={15} />
                Pro Unlocked
              </>
            ) : (
              <>
                <Lock size={14} />
                Unlock Pro — $19
              </>
            )}
          </button>
        </div>
      </header>

      <main className="main-container">
        {activeTab === 'itinerary' ? (
          <DynamicItinerary
            initialResort={calcInputs.resort}
            initialPace={calcInputs.pace}
            checkInDate={calcInputs.checkInDate}
            parkDays={Math.min(10, Math.max(1, calcInputs.parkDays))}
            partySize={Math.max(1, calcInputs.adults + calcInputs.kids)}
            hotelId={calcInputs.hotelId}
            hotelByNight={calcInputs.hotelByNight}
            selectedRestaurantIds={selectedRestaurantIds}
            onParkDaysChange={(nextDays) =>
              setCalcInputs((prev) => ({ ...prev, parkDays: Math.min(10, Math.max(1, nextDays)) }))
            }
            isPro={isPro}
            onRequestUnlock={() => setShowUnlockModal(true)}
          />
        ) : (
          <TripCalculator
            inputs={calcInputs}
            onChange={setCalcInputs}
            onLaunchBuilder={() => setActiveTab('itinerary')}
          />
        )}
      </main>

      <UnlockModal
        isOpen={showUnlockModal}
        onClose={() => setShowUnlockModal(false)}
        onDemoUnlock={handleDemoUnlock}
      />
    </div>
  );
}

export default App;
