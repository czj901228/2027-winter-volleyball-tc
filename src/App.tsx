import { AppShell } from './components/AppShell';
import { CourtModeModal } from './components/CourtModeModal';
import { PersonalPassportCard } from './components/PersonalPassportCard';
import { EventHubTab } from './components/tabs/EventHubTab';
import { ItineraryTab } from './components/tabs/ItineraryTab';
import { LogisticsTab } from './components/tabs/LogisticsTab';
import { MapCarpoolTab } from './components/tabs/MapCarpoolTab';
import { VolleyballTab } from './components/tabs/VolleyballTab';
import { TripProvider, useTrip } from './context/TripContext';

function TripWorkspace() {
  const { activeTab } = useTrip();

  return (
    <AppShell>
      <PersonalPassportCard />
      {activeTab === 'itinerary' && <ItineraryTab />}
      {activeTab === 'volleyball' && <VolleyballTab />}
      {activeTab === 'event' && <EventHubTab />}
      {activeTab === 'map' && <MapCarpoolTab />}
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
