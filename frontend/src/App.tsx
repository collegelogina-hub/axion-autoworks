import React, { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { MotionConfig, motion } from "framer-motion";
import { Footer } from "./components/Footer";
import { ScrollProgressBar } from "./components/FramerUI";
import { PREMIUM_EASE } from "./components/MotionPrimitives";
import { Navbar } from "./components/Navbar";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { SplashScreen } from "./components/SplashScreen";
import { StickyMobileCTA } from "./components/StickyMobileCTA";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { SettingsProvider } from "./context/SettingsContext";
import { ThemeProvider } from "./context/ThemeContext";
import { HomePage } from "./pages/public/HomePage";

const ServicesPage = lazy(() =>
  import("./pages/public/ServicesPage").then((m) => ({ default: m.ServicesPage }))
);
const OffersPage = lazy(() =>
  import("./pages/public/OffersPage").then((m) => ({ default: m.OffersPage }))
);
const AdvisorPage = lazy(() =>
  import("./pages/public/AdvisorPage").then((m) => ({ default: m.AdvisorPage }))
);
const BookPage = lazy(() =>
  import("./pages/public/BookPage").then((m) => ({ default: m.BookPage }))
);
const TrackBookingPage = lazy(() =>
  import("./pages/public/TrackBookingPage").then((m) => ({ default: m.TrackBookingPage }))
);
const LoginPage = lazy(() =>
  import("./pages/public/LoginPage").then((m) => ({ default: m.LoginPage }))
);
const LegalPage = lazy(() =>
  import("./pages/public/LegalPage").then((m) => ({ default: m.LegalPage }))
);
const CreditsPage = lazy(() =>
  import("./pages/customer/CreditsPage").then((m) => ({ default: m.CreditsPage }))
);
const CustomerDashboardPage = lazy(() =>
  import("./pages/customer/CustomerDashboardPage").then((m) => ({ default: m.CustomerDashboardPage }))
);
const OwnerDashboardPage = lazy(() =>
  import("./pages/owner/OwnerDashboardPage").then((m) => ({ default: m.OwnerDashboardPage }))
);

const RouteFallback: React.FC = () => (
  <div className="flex min-h-[60vh] items-center justify-center px-4">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-[#EF233C]" />
  </div>
);

const AppShell: React.FC = () => {
  const location = useLocation();
  const { isAuthenticated, isGarageStaff, loading } = useAuth();
  const isOwnerRoute = location.pathname.startsWith("/owner");
  const isPublicLegal = ["/privacy-policy", "/terms", "/refund-policy"].includes(location.pathname);

  useEffect(() => {
    if (typeof window !== "undefined" && !/jsdom/i.test(window.navigator.userAgent)) {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  if (!loading && isAuthenticated && isGarageStaff && !isOwnerRoute && !isPublicLegal) {
    return <Navigate to="/owner" replace />;
  }

  const routes = (
    <Suspense fallback={<RouteFallback />}>
      <Routes location={location}>
        <Route path="/" element={<HomePage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/offers" element={<OffersPage />} />
        <Route path="/advisor" element={<AdvisorPage />} />
        <Route
          path="/book"
          element={
            <ProtectedRoute>
              <BookPage />
            </ProtectedRoute>
          }
        />
        <Route path="/track" element={<TrackBookingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/privacy-policy" element={<LegalPage type="privacy" />} />
        <Route path="/terms" element={<LegalPage type="terms" />} />
        <Route path="/refund-policy" element={<LegalPage type="refund" />} />
        <Route path="/credits" element={<CreditsPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <CustomerDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/owner"
          element={
            <ProtectedRoute requireStaff>
              <OwnerDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );

  if (isOwnerRoute) {
    return (
      <div className="min-h-screen bg-[#090A0D] text-[#F8FAFC]">
        <SplashScreen />
        {routes}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#090A0D] text-[#F8FAFC]">
      <SplashScreen />
      <ScrollProgressBar />
      <Navbar />
      <main className="flex-1 pb-16 md:pb-0">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0.92, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: PREMIUM_EASE }}
        >
          {routes}
        </motion.div>
      </main>
      <Footer />
      <StickyMobileCTA />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ThemeProvider>
          <AuthProvider>
            <SettingsProvider>
              <AppShell />
            </SettingsProvider>
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </MotionConfig>
  );
};

export default App;
