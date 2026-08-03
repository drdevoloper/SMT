import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import Layout from './components/Layout';
import { Spinner } from './components/ui';

const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Trips = lazy(() => import('./pages/Trips'));
const TripForm = lazy(() => import('./pages/TripForm'));
const Drivers = lazy(() => import('./pages/Drivers'));
const Services = lazy(() => import('./pages/Services'));
const Settings = lazy(() => import('./pages/Settings'));

function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <FullLoader />;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
function FullLoader() { return <div className="grid h-screen place-items-center"><Spinner /></div>; }

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<FullLoader />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Protected />}>
              <Route element={<Layout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/trips" element={<Trips />} />
                <Route path="/trips/new" element={<TripForm />} />
                <Route path="/trips/:id" element={<TripForm />} />
                <Route path="/drivers" element={<Drivers />} />
                <Route path="/services" element={<Services />} />
                <Route path="/settings" element={<Settings />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
