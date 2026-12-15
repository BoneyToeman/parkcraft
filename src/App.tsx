import { useState } from 'react';
import { Calculator, CalendarRange, Castle, Check, Lock } from 'lucide-react';
import { TripCalculator } from './components/TripCalculator';
import { DynamicItinerary } from './components/DynamicItinerary';
import { UnlockModal } from './components/UnlockModal';
import { calculateTrip, type CalcInputs } from './utils/calculator';

type ActiveTab = 'calculator' | 'itinerary';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('calculator');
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

  const [calcInputs, setCalcInputs] = useState<CalcInputs>({
    resort: 'wdw',
    adults: 2,
    kids: 2,
    parkDays: 4,
    nights: 5,
    season: 'regular',
    hotelTier: 'moderate',
    diningStyle: 'mixed',
    pace: 'rope_drop',
  });

  const calcResults = calculateTrip(calcInputs);

  const handleDemoUnlock = () => {
    setIsPro(true);
    try {
      localStorage.setItem('parkcraft_pro', 'true');
    } catch {
      // ignore storage errors
    }
  };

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
              className={`nav-tab ${activeTab === 'calculator' ? 'active' : ''}`}
              onClick={() => setActiveTab('calculator')}
            >
              <Calculator size={16} />
              Trip &amp; ROI Calculator
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'itinerary' ? 'active' : ''}`}
              onClick={() => setActiveTab('itinerary')}
            >
              <CalendarRange size={16} />
              Dynamic Itinerary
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
        {activeTab === 'calculator' ? (
          <TripCalculator
            inputs={calcInputs}
            onChange={setCalcInputs}
            onLaunchBuilder={() => setActiveTab('itinerary')}
          />
        ) : (
          <DynamicItinerary
            key={`${calcInputs.resort}-${calcInputs.pace}`}
            initialResort={calcInputs.resort}
            initialPace={calcInputs.pace}
            initialUseLL={calcResults.llVerdict !== 'Skip & Rope Drop'}
            isPro={isPro}
            onRequestUnlock={() => setShowUnlockModal(true)}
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
