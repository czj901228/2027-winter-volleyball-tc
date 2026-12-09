import { lazy, Suspense } from 'react';
import { AppShell } from './components/AppShell';
import { CourtModeModal } from './components/CourtModeModal';
import { PersonalPassportCard } from './components/PersonalPassportCard';
import { EventHubTab } from './components/tabs/EventHubTab';
import { ItineraryTab } from './components/tabs/ItineraryTab';
import { LogisticsTab } from './components/tabs/LogisticsTab';
import { VolleyballTab } from './components/tabs/VolleyballTab';
import { TripProvider } from './context/TripContext';
import { useTrip } from './context/useTrip';

const MapCarpoolTab = lazy(() =>
  import('./components/tabs/MapCarpoolTab').then((m) => ({
    default: m.MapCarpoolTab,
  })),
);

function TripWorkspace() {
  const { activeTab } = useTrip();

  return (
    <AppShell>
      <PersonalPassportCard />
      {activeTab === 'itinerary' && <ItineraryTab />}
      {activeTab === 'volleyball' && <VolleyballTab />}
      {activeTab === 'event' && <EventHubTab />}
      {activeTab === 'map' && (
        <Suspense
          fallback={
            <div className="apple-card" style={{ textAlign: 'center', padding: 36 }}>
              <span className="muted">載入分車地圖模組中…</span>
            </div>
          }
        >
          <MapCarpoolTab />
        </Suspense>
      )}
      {activeTab === 'logistics' && <LogisticsTab />}
      <CourtModeModal />
    </AppShell>
  );
}

export default function App() {
  return (
    <TripProvider>
      <TripWorkspace />
    </TripProvider>
  );
}
