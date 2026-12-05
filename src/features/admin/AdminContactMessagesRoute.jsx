import { AdminSectionGuard } from "./AdminRouteGuards";
import ContactMessagesPage from "./ContactMessagesPage";

export default function AdminContactMessagesRoute() {
  return (
    <AdminSectionGuard section="contact_messages">
      <ContactMessagesPage />
    </AdminSectionGuard>
  );
}
