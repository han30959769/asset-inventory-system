import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { LoginPage } from './components/LoginPage';
import { ScannerView } from './components/ScannerView';
import { DashboardView } from './components/DashboardView';
import { AssetListView } from './components/AssetListView';
import { LocationsView } from './components/LocationsView';
import { ReportsView } from './components/ReportsView';
import { UsersView } from './components/UsersView';
import { ConnectionView } from './components/ConnectionView';
import type { LocationTarget } from './types';

const AppContent: React.FC = () => {
  const { user, loading, activeTab, setActiveTab } = useApp();
  const [scanLocationTarget, setScanLocationTarget] = useState<LocationTarget | undefined>(
    undefined
  );

  if (!user) {
    return <LoginPage />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center gap-3 text-white">
        <Loader2 className="h-10 w-10 animate-spin text-sky-400" />
        <p className="text-base font-bold">正在同步 Google Sheets 財產清冊...</p>
      </div>
    );
  }

  const handleGoToScanLocation = (target: LocationTarget) => {
    setScanLocationTarget(target);
    setActiveTab('scanner');
  };

  return (
    <Layout>
      {activeTab === 'scanner' && <ScannerView initialLocation={scanLocationTarget} />}
      {activeTab === 'dashboard' && (
        <DashboardView onGoToScanLocation={handleGoToScanLocation} />
      )}
      {activeTab === 'assets' && <AssetListView />}
      {activeTab === 'locations' && user.role === 'Admin' && <LocationsView />}
      {activeTab === 'reports' && <ReportsView />}
      {activeTab === 'users' && user.role === 'Admin' && <UsersView />}
      {activeTab === 'connection' && user.role === 'Admin' && <ConnectionView />}
    </Layout>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
