import { AdminSectionGuard } from "./AdminRouteGuards";
import PodcastEpisodeManagementPage from "./PodcastEpisodeManagementPage";

export default function AdminEpisodesRoute() {
  return (
    <AdminSectionGuard section="podcasts">
      <PodcastEpisodeManagementPage />
    </AdminSectionGuard>
  );
}
