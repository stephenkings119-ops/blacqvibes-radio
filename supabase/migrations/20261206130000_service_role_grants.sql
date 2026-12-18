-- Grant service_role access to all core tables
-- This is needed because the RLS migration revoked all from anon, authenticated
-- but service_role should have full access

grant all on table
  public.admin_profiles,
  public.admin_permissions,
  public.media_assets,
  public.presenters,
  public.shows,
  public.show_schedules,
  public.podcasts,
  public.podcast_episodes,
  public.mixes,
  public.news_categories,
  public.news_articles,
  public.news_article_relations,
  public.homepage_featured_items,
  public.website_settings,
  public.radio_settings,
  public.contact_messages,
  public.admin_activity,
  public.analytics_page_views
to service_role;

grant all on table
  private.contact_submission_limits
to service_role;

grant usage, select on all sequences in schema public to service_role;
grant usage, select on all sequences in schema private to service_role;

grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to service_role;