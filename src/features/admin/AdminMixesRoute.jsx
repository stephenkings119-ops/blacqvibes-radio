import { AdminSectionGuard } from "./AdminRouteGuards";
import MixManagementPage from "./MixManagementPage";

export default function AdminMixesRoute() {
  return (
    <AdminSectionGuard section="mixes">
      <MixManagementPage />
    </AdminSectionGuard>
  );
}
