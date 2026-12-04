import { Component, Suspense, lazy } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useApp } from './lib/context';
import { useMeta } from './lib/hooks';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import Home from './pages/Home';
import MemberHome from './pages/MemberHome';
import Project from './pages/Project';
import GalleryPage from './pages/GalleryPage';
import About from './pages/About';
import Reviews from './pages/Reviews';
import Booking from './pages/Booking';
import Prints from './pages/Prints';
import Lagos from './pages/Lagos';
import { Chat, Enquiry } from './pages/Contact';
import { ForgotPassword, Login, Register, ResetPassword } from './pages/Auth';

const Account = lazy(() => import('./pages/Account'));
const Invoice = lazy(() => import('./pages/Invoice'));
const PaymentComplete = lazy(() => import('./pages/PaymentComplete'));
const Admin = lazy(() => import('./admin/Admin'));

// The server enforces permissions; this only keeps people on pages that make sense for them.
function Guard({ role, children }) {
  const { user, ready } = useApp();
  const { pathname, search } = useLocation();
  if (!ready) return <div className="wrap"><Spinner label="Checking your sign-in" /></div>;
  if (!user || (role === 'admin' && user.role !== 'admin')) return <Navigate to={role === 'admin' ? '/admin/login' : '/login'} state={{ from: pathname + search }} replace />;
  if (role === 'customer' && user.role === 'admin') return <Navigate to="/admin" replace />;
  return children;
}

// Visitors get the public home page. After sign-in, Home shows current offers, the portfolio and prices.
function HomeRoute() {
  const { user, ready } = useApp();
  if (!ready) return <div className="wrap"><Spinner /></div>;
  return user ? <MemberHome /> : <Home />;
}

function NotFound() {
  useMeta('Page not found');
  return <div className="wrap py-20"><h1>Page not found</h1><p className="mt-4"><Link className="link" to="/">Go to the home page</Link></p></div>;
}

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="wrap py-20" role="alert"><h1>This page could not be shown</h1><button className="btn-primary mt-4" onClick={() => window.location.reload()}>Reload the page</button></div>;
  }
}

export default function App() {
  return (
    <Boundary>
      <Suspense fallback={<div className="wrap"><Spinner /></div>}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomeRoute />} />
            <Route path="about" element={<About />} />
            {/* Browsing is open to everyone. Booking, paying, rating and commenting need an account, and the server enforces that. */}
            <Route path="portfolio" element={<Navigate to="/gallery" replace />} />
            <Route path="gallery" element={<GalleryPage />} />
            <Route path="gallery/:id" element={<Project />} />
            <Route path="booking" element={<Booking />} />
            <Route path="prices" element={<Navigate to="/booking" replace />} />
            <Route path="prints" element={<Prints />} />
            <Route path="lagos" element={<Lagos />} />
            <Route path="reviews" element={<Reviews />} />
            <Route path="chat" element={<Chat />} />
            <Route path="enquiry" element={<Enquiry />} />
            <Route path="invoice/:id" element={<Guard><Invoice /></Guard>} />
            <Route path="payment/complete" element={<Guard role="customer"><PaymentComplete /></Guard>} />
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="admin/login" element={<Login admin />} />
            <Route path="account" element={<Guard role="customer"><Account /></Guard>} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="admin/*" element={<Guard role="admin"><Admin /></Guard>} />
        </Routes>
      </Suspense>
    </Boundary>
  );
}
