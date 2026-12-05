import { AdminSectionGuard } from "./AdminRouteGuards";
import AdminUsersManagementPage from "./AdminUsersManagementPage";

export default function AdminUsersRoute() {
  return (
    <AdminSectionGuard masterOnly>
      <AdminUsersManagementPage />
    </AdminSectionGuard>
  );
}
