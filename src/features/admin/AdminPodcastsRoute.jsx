import { AdminSectionGuard } from "./AdminRouteGuards";
import PodcastManagementPage from "./PodcastManagementPage";

export default function AdminPodcastsRoute() {
  return (
    <AdminSectionGuard section="podcasts">
      <PodcastManagementPage />
    </AdminSectionGuard>
  );
}
