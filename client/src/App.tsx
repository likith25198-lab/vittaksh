import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MarketDashboardPage } from './pages/MarketDashboardPage';
import { HostControlPanelPage } from './pages/HostControlPanelPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MarketDashboardPage />} />
        <Route path="/display" element={<MarketDashboardPage />} />
        <Route path="/display/:slug" element={<MarketDashboardPage />} />
        <Route path="/host" element={<HostControlPanelPage />} />
        <Route path="/host/*" element={<HostControlPanelPage />} />
        <Route path="*" element={<Navigate to="/display" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
