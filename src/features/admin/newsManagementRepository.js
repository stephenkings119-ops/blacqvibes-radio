import { getSupabaseClient } from "../../lib/supabaseClient";
import { getShowArtworkUrl } from "./showMediaApi";

const ARTICLE_COLUMNS = `
  id,title,slug,excerpt,body,category_id,author_name,image_asset_id,
  status,featured_rank,published_at,archived_at,created_at,updated_at,
  category:news_categories!news_articles_category_id_fkey(id,name,slug,is_active),
  image:media_assets!news_articles_image_asset_id_fkey(
    id,bucket_id,object_path,media_kind,alt_text,status
  )
`;

export async function listNewsArticles({
  page = 1,
  pageSize = 15,
  search = "",
  status = "all",
  categoryId = "all",
}) {
  let query = getSupabaseClient()
    .from("news_articles")
    .select(ARTICLE_COLUMNS, { count: "exact" })
    .order("updated_at", { ascending: false });
  if (status !== "all") query = query.eq("status", status);
  if (categoryId !== "all") query = query.eq("category_id", categoryId);
  if (search.trim()) query = query.ilike("title", `%${search.trim()}%`);

  const start = (page - 1) * pageSize;
  const { data, count, error } = await query.range(start, start + pageSize - 1);
  if (error) throw error;
  if (count === null) throw new Error("The article count was not returned.");
  return { items: (data ?? []).map(mapArticle), totalCount: count };
}

export async function listNewsCategories({ activeOnly = false } = {}) {
  let query = getSupabaseClient()
    .from("news_categories")
    .select("id,name,slug,is_active")
    .order("name", { ascending: true });
  if (activeOnly) query = query.eq("is_active", true);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function newsArticleSlugExists(slug, excludeId = null) {
  let query = getSupabaseClient()
    .from("news_articles")
    .select("id")
    .eq("slug", slug)
    .limit(1);
  if (excludeId) query = query.neq("id", excludeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function createNewsArticle(values) {
  const { data, error } = await getSupabaseClient()
    .from("news_articles")
    .insert(values)
    .select(ARTICLE_COLUMNS)
    .single();
  if (error) throw error;
  return mapArticle(data);
}

export async function updateNewsArticle(articleId, values) {
  const { data, error } = await getSupabaseClient()
    .from("news_articles")
    .update(values)
    .eq("id", articleId)
    .select(ARTICLE_COLUMNS)
    .single();
  if (error) throw error;
  return mapArticle(data);
}

export async function transitionNewsArticleStatus(articleId, status) {
  const { data, error } = await getSupabaseClient()
    .from("news_articles")
    .update({ status })
    .eq("id", articleId)
    .select(ARTICLE_COLUMNS)
    .single();
  if (error) throw error;
  return mapArticle(data);
}

function mapArticle(row) {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt ?? "",
    body: Array.isArray(row.body) ? row.body : [],
    categoryId: row.category_id,
    category: row.category
      ? { id: row.category.id, name: row.category.name, active: row.category.is_active }
      : null,
    authorName: row.author_name ?? "",
    imageAssetId: row.image_asset_id,
    imageStatus: row.image?.status ?? null,
    imageAlt: row.image?.alt_text ?? "",
    imageUrl: getShowArtworkUrl(row.image
      ? {
          id: row.image.id,
          path: row.image.object_path,
          bucket: row.image.bucket_id,
          kind: row.image.media_kind,
          status: row.image.status,
        }
      : null),
    status: row.status,
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    updatedAt: row.updated_at,
  };
}

export async function deleteNewsArticle(articleId) {
  const supabase = getSupabaseClient();

  const { data: article, error: fetchError } = await supabase
    .from("news_articles")
    .select("image_asset_id")
    .eq("id", articleId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!article) throw new Error("News article not found.");

  const { error } = await supabase
    .from("news_articles")
    .delete()
    .eq("id", articleId);

  if (error) throw error;

  if (article.image_asset_id) {
    await supabase
      .from("media_assets")
      .delete()
      .eq("id", article.image_asset_id);
  }

  return { deletedId: articleId };
}

export async function deleteNewsCategory(categoryId) {
  const { error } = await getSupabaseClient()
    .from("news_categories")
    .delete()
    .eq("id", categoryId);

  if (error) throw error;

  return { deletedId: categoryId };
}
