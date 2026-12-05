import { AdminSectionGuard } from "./AdminRouteGuards";
import HomepageManagementPage from "./HomepageManagementPage";

export default function AdminHomepageRoute() {
  return (
    <AdminSectionGuard section="homepage">
      <HomepageManagementPage />
    </AdminSectionGuard>
  );
}
