import { AdminSectionGuard } from "./AdminRouteGuards";
import ScheduleManagementPage from "./ScheduleManagementPage";

export default function AdminSchedulesRoute() {
  return (
    <AdminSectionGuard section="shows">
      <ScheduleManagementPage />
    </AdminSectionGuard>
  );
}
