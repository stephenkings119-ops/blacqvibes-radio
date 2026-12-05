import { AdminSectionGuard } from "./AdminRouteGuards";
import PresenterManagementPage from "./PresenterManagementPage";

export default function AdminPresentersRoute() {
  return (
    <AdminSectionGuard section="presenters">
      <PresenterManagementPage />
    </AdminSectionGuard>
  );
}
