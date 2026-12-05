const navigationItems = [
  { label: "Dashboard", to: "/admin/dashboard", icon: "01" },
  { label: "Analytics", to: "/admin/analytics", icon: "02", section: "analytics" },
  { label: "Shows", to: "/admin/shows", icon: "03", section: "shows" },
  {
    label: "Presenters",
    to: "/admin/presenters",
    icon: "04",
    section: "presenters",
  },
  {
    label: "Schedules",
    to: "/admin/schedules",
    icon: "05",
    section: "shows",
  },
  {
    label: "Podcasts",
    to: "/admin/podcasts",
    icon: "06",
    section: "podcasts",
  },
  {
    label: "Podcast Episodes",
    to: "/admin/episodes",
    icon: "07",
    section: "podcasts",
  },
  { label: "Mixes", to: "/admin/mixes", icon: "08", section: "mixes" },
  {
    label: "News & Articles",
    to: "/admin/news",
    icon: "09",
    section: "news",
  },
  {
    label: "Homepage Content",
    to: "/admin/homepage",
    icon: "10",
    section: "homepage",
  },
  {
    label: "Contact Messages",
    to: "/admin/contact-messages",
    icon: "11",
    section: "contact_messages",
  },
  { label: "Media Library", to: "/admin/media", icon: "12", section: "media" },
  { label: "Admin Users", to: "/admin/admin-users", icon: "13", masterOnly: true },
  { label: "Settings", to: "/admin/settings", icon: "14", masterOnly: true },
];

export function getAdminNavigation(profile, permissions) {
  const isMaster = profile?.role === "master_admin";
  return navigationItems.filter((item) => {
    if (item.masterOnly) return isMaster;
    if (!item.section || isMaster) return true;
    return permissions.some(
      (permission) => permission.section === item.section,
    );
  });
}
