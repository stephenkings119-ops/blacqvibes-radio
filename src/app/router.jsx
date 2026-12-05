import { createBrowserRouter, Navigate } from "react-router-dom";
import HomePage from "../features/home/HomePage";
import ContactPage from "../features/contact/ContactPage";
import LiveRadioPage from "../features/live/LiveRadioPage";
import MixDetailPage from "../features/mixes/MixDetailPage";
import MixesPage from "../features/mixes/MixesPage";
import NewsArticlePage from "../features/news/NewsArticlePage";
import NewsPage from "../features/news/NewsPage";
import PodcastEpisodePage from "../features/podcasts/PodcastEpisodePage";
import PodcastsPage from "../features/podcasts/PodcastsPage";
import ShowDetailPage from "../features/shows/ShowDetailPage";
import ShowsPage from "../features/shows/ShowsPage";
import RoutePlaceholder from "../components/layout/RoutePlaceholder";
import SiteLayout from "../components/layout/SiteLayout";

export const router = createBrowserRouter([
  {
    path: "admin",
    hydrateFallbackElement: (
      <main
        aria-live="polite"
        style={{
          alignItems: "center",
          background: "#090909",
          color: "#f7f7f7",
          display: "grid",
          minHeight: "100svh",
          padding: "1.5rem",
        }}
      >
        Loading secure admin workspace...
      </main>
    ),
    lazy: async () => {
      const { default: AdminAuthRoot } = await import(
        "../features/admin/AdminAuthRoot"
      );
      return { Component: AdminAuthRoot };
    },
    children: [
      {
        path: "login",
        lazy: async () => {
          const { default: AdminLoginPage } = await import(
            "../features/admin/AdminLoginPage"
          );
          return { Component: AdminLoginPage };
        },
      },
      {
        lazy: async () => {
          const { RequireAdmin } = await import(
            "../features/admin/AdminRouteGuards"
          );
          return { Component: RequireAdmin };
        },
        children: [
          {
            lazy: async () => {
              const { default: AdminLayout } = await import(
                "../features/admin/AdminLayout"
              );
              return { Component: AdminLayout };
            },
            children: [
              { index: true, element: <Navigate to="/admin/dashboard" replace /> },
              {
                path: "dashboard",
                lazy: async () => {
                  const { default: AdminDashboardPage } = await import(
                    "../features/admin/AdminDashboardPage"
                  );
                  return { Component: AdminDashboardPage };
                },
              },
              {
                path: "analytics",
                lazy: async () => {
                  const { default: AdminAnalyticsRoute } = await import(
                    "../features/admin/AdminAnalyticsRoute"
                  );
                  return { Component: AdminAnalyticsRoute };
                },
              },
              {
                path: "shows",
                lazy: async () => {
                  const { default: AdminShowsRoute } = await import(
                    "../features/admin/AdminShowsRoute"
                  );
                  return { Component: AdminShowsRoute };
                },
              },
              {
                path: "presenters",
                lazy: async () => {
                  const { default: AdminPresentersRoute } = await import(
                    "../features/admin/AdminPresentersRoute"
                  );
                  return { Component: AdminPresentersRoute };
                },
              },
              {
                path: "schedules",
                lazy: async () => {
                  const { default: AdminSchedulesRoute } = await import(
                    "../features/admin/AdminSchedulesRoute"
                  );
                  return { Component: AdminSchedulesRoute };
                },
              },
              {
                path: "episodes",
                lazy: async () => {
                  const { default: AdminEpisodesRoute } = await import(
                    "../features/admin/AdminEpisodesRoute"
                  );
                  return { Component: AdminEpisodesRoute };
                },
              },
              {
                path: "podcasts",
                lazy: async () => {
                  const { default: AdminPodcastsRoute } = await import(
                    "../features/admin/AdminPodcastsRoute"
                  );
                  return { Component: AdminPodcastsRoute };
                },
              },
              {
                path: "mixes",
                lazy: async () => {
                  const { default: AdminMixesRoute } = await import(
                    "../features/admin/AdminMixesRoute"
                  );
                  return { Component: AdminMixesRoute };
                },
              },
              {
                path: "news",
                lazy: async () => {
                  const { default: AdminNewsRoute } = await import(
                    "../features/admin/AdminNewsRoute"
                  );
                  return { Component: AdminNewsRoute };
                },
              },
              {
                path: "homepage",
                lazy: async () => {
                  const { default: AdminHomepageRoute } = await import(
                    "../features/admin/AdminHomepageRoute"
                  );
                  return { Component: AdminHomepageRoute };
                },
              },
              {
                path: "contact-messages",
                lazy: async () => {
                  const { default: AdminContactMessagesRoute } = await import(
                    "../features/admin/AdminContactMessagesRoute"
                  );
                  return { Component: AdminContactMessagesRoute };
                },
              },
              {
                path: "media",
                lazy: async () => {
                  const { default: AdminMediaRoute } = await import(
                    "../features/admin/AdminMediaRoute"
                  );
                  return { Component: AdminMediaRoute };
                },
              },
              {
                path: "settings",
                lazy: async () => {
                  const { default: AdminSettingsRoute } = await import(
                    "../features/admin/AdminSettingsRoute"
                  );
                  return { Component: AdminSettingsRoute };
                },
              },
              {
                path: "admin-users",
                lazy: async () => {
                  const { default: AdminUsersRoute } = await import(
                    "../features/admin/AdminUsersRoute"
                  );
                  return { Component: AdminUsersRoute };
                },
              },
              { path: "admins", element: <Navigate to="/admin/admin-users" replace /> },
              { path: "*", element: <Navigate to="/admin/dashboard" replace /> },
            ],
          },
        ],
      },
    ],
  },
  {
    element: <SiteLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "live", element: <LiveRadioPage /> },
      { path: "shows", element: <ShowsPage /> },
      { path: "shows/:slug", element: <ShowDetailPage /> },
      { path: "podcasts", element: <PodcastsPage /> },
      { path: "podcasts/:episodeSlug", element: <PodcastEpisodePage /> },
      { path: "mixes", element: <MixesPage /> },
      { path: "mixes/:mixSlug", element: <MixDetailPage /> },
      { path: "news", element: <NewsPage /> },
      { path: "news/:articleSlug", element: <NewsArticlePage /> },
      { path: "contact", element: <ContactPage /> },
      {
        path: "*",
        element: <RoutePlaceholder title="Page not found" />,
      },
    ],
  },
]);
