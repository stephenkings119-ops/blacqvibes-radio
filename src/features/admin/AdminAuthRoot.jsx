import { Outlet } from "react-router-dom";
import AdminAuthProvider from "./adminAuth";

export default function AdminAuthRoot() {
  return (
    <AdminAuthProvider>
      <Outlet />
    </AdminAuthProvider>
  );
}
