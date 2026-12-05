import { AdminSectionGuard } from "./AdminRouteGuards";
import SettingsManagementPage from "./SettingsManagementPage";

export default function AdminSettingsRoute() {
  return (
    <AdminSectionGuard masterOnly>
      <SettingsManagementPage />
    </AdminSectionGuard>
  );
}
