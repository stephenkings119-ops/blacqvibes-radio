import { AdminSectionGuard } from "./AdminRouteGuards";
import ShowManagementPage from "./ShowManagementPage";

export default function AdminShowsRoute() {
  return (
    <AdminSectionGuard section="shows">
      <ShowManagementPage />
    </AdminSectionGuard>
  );
}
