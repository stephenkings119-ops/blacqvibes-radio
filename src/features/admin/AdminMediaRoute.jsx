import { AdminSectionGuard } from "./AdminRouteGuards";
import MediaLibraryPage from "./MediaLibraryPage";

export default function AdminMediaRoute() {
  return (
    <AdminSectionGuard section="media">
      <MediaLibraryPage />
    </AdminSectionGuard>
  );
}
