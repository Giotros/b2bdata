import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import App from './App.jsx';
import './index.css';

// Secondary routes load on demand, so the tool itself stays light.
const TermsOfUse = lazy(() => import('./pages/Terms.jsx'));
const PrivacyPolicy = lazy(() => import('./pages/Privacy.jsx'));
const CookiePolicy = lazy(() => import('./pages/Cookies.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <Suspense fallback={<p style={{ padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>Loading</p>}>
          <Routes>
            <Route path="/" element={<App />} />
            <Route path="/terms" element={<TermsOfUse />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/cookies" element={<CookiePolicy />} />
            <Route path="/admin" element={<Admin />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </HelmetProvider>
  </React.StrictMode>,
);
