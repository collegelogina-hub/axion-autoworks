import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  requireStaff?: boolean;
}> = ({ children, requireStaff = false }) => {
  const { isAuthenticated, isGarageStaff, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-400">
        Verifying session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (requireStaff && !isGarageStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};
