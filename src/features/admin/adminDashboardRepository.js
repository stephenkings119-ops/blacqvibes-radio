import { getSupabaseClient } from "../../lib/supabaseClient";

const summarySections = [
  { label: "Shows", table: "shows", section: "shows" },
  { label: "Podcast episodes", table: "podcast_episodes", section: "podcasts" },
  { label: "Mixes", table: "mixes", section: "mixes" },
  { label: "News articles", table: "news_articles", section: "news" },
];

export async function getDashboardSummary({ isMaster, permissions }) {
  const supabase = getSupabaseClient();
  return Promise.all(
    summarySections.map(async ({ label, table, section }) => {
      const hasAccess =
        isMaster ||
        permissions.some((permission) => permission.section === section);
      if (!hasAccess) return { label, count: null };

      const { count, error } = await supabase
        .from(table)
        .select("id", { count: "exact", head: true });

      if (error) throw error;
      if (count === null) {
        throw new Error(`The ${label.toLowerCase()} count was not returned.`);
      }
      return { label, count };
    }),
  );
}
