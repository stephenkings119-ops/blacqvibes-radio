import { AdminSectionGuard } from "./AdminRouteGuards";
import NewsManagementPage from "./NewsManagementPage";

export default function AdminNewsRoute() {
  return (
    <AdminSectionGuard section="news">
      <NewsManagementPage />
    </AdminSectionGuard>
  );
}
