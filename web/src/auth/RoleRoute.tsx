import { Navigate, Outlet } from "react-router-dom";
import { useAuth, type UserRole } from "./AuthContext";

export default function RoleRoute({ role }: { role: UserRole }) {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role !== role) {
    return <Navigate to={user.role === "participant" ? "/participant" : "/dashboard"} replace />;
  }
  return <Outlet />;
}
