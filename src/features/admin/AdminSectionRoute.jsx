import { AdminSectionGuard } from "./AdminRouteGuards";
import AdminSectionPage from "./AdminSectionPage";

export default function AdminSectionRoute({
  masterOnly = false,
  section,
  table,
  title,
}) {
  return (
    <AdminSectionGuard masterOnly={masterOnly} section={section}>
      <AdminSectionPage table={table} title={title} />
    </AdminSectionGuard>
  );
}
