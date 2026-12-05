import { AdminSectionGuard } from "./AdminRouteGuards";
import AdminAnalyticsPage from "./AdminAnalyticsPage";

export default function AdminAnalyticsRoute() {
  return (
    <AdminSectionGuard section="analytics">
      <AdminAnalyticsPage />
    </AdminSectionGuard>
  );
}
