import { revalidatePath, updateTag } from "next/cache";
import { CACHE_TAGS } from "@/lib/data/catalogue";

/**
 * Central admin cache invalidation.
 *
 * Entity writes used to revalidate only their own list page (e.g. a new
 * service area refreshed its own page but left `/admin/rules/new` serving a
 * stale RSC payload with the old dropdown). Every consumer
 * page that embeds that entity must be expired here.
 *
 * Prefer these helpers over one-off `revalidatePath` calls in actions.
 */

/** Tag for anything that feeds rule Scope / Condition pickers. */
export const RULE_FORM_OPTIONS_TAG = "rule-form-options";

/** Tag for outlet / service-area admin reads. */
export const LOCATIONS_TAG = "locations";

function revalidateRulesSurfaces() {
  updateTag(RULE_FORM_OPTIONS_TAG);
  // Layout scope covers /admin/rules, /new, /[id], /simulate.
  revalidatePath("/admin/rules", "layout");
  revalidatePath("/admin/coupons");
}

function revalidateProductSurfaces() {
  updateTag(CACHE_TAGS.catalogue);
  revalidatePath("/admin/products", "layout");
  revalidatePath("/admin/stock");
  revalidatePath("/shop", "layout");
}

/** Outlets, service areas, coverage, markets — anything that moves the pincode gate. */
export function invalidateLocations() {
  updateTag(LOCATIONS_TAG);
  updateTag(CACHE_TAGS.catalogue);
  revalidatePath("/admin/outlets", "layout");
  revalidatePath("/admin/markets", "layout");
  revalidatePath("/admin/stock");
  revalidatePath("/admin/products", "layout");
  // What a pincode can buy may have changed.
  revalidatePath("/", "layout");
  // Rules pick outlets and markets.
  revalidateRulesSurfaces();
}

/** Categories (nav + product form + rule scopes). */
export function invalidateCategories() {
  updateTag(CACHE_TAGS.categories);
  updateTag(CACHE_TAGS.catalogue);
  revalidatePath("/admin/categories", "layout");
  revalidatePath("/admin/products", "layout");
  revalidatePath("/shop", "layout");
  revalidateRulesSurfaces();
}

/** Collections (shop + rule scopes). */
export function invalidateCollections() {
  updateTag(CACHE_TAGS.collections);
  updateTag(CACHE_TAGS.catalogue);
  revalidatePath("/admin/collections", "layout");
  revalidatePath("/shop", "layout");
  revalidateRulesSurfaces();
}

/** Products / variants / media. */
export function invalidateProducts(slug?: string) {
  revalidateProductSurfaces();
  if (slug) revalidatePath(`/shop/${slug}`);
  revalidateRulesSurfaces();
}

/** CMS content blocks. */
export function invalidateContent() {
  updateTag(CACHE_TAGS.content);
  revalidatePath("/admin/content", "layout");
  revalidatePath("/");
}

/** Search discovery curation. */
export function invalidateSearchDiscovery() {
  revalidatePath("/admin/content", "layout");
  revalidatePath("/search");
  revalidatePath("/");
}

/** Commerce rules themselves. */
export function invalidateRules(ruleId?: string) {
  revalidateRulesSurfaces();
  if (ruleId) revalidatePath(`/admin/rules/${ruleId}`);
}

/** Orders (admin + customer). */
export function invalidateOrders(orderId?: string) {
  revalidatePath("/admin/orders", "layout");
  revalidatePath("/account/orders", "layout");
  if (orderId) {
    revalidatePath(`/admin/orders/${orderId}`);
    revalidatePath(`/account/orders/${orderId}`);
  }
}

/** Returns queue. */
export function invalidateReturns() {
  revalidatePath("/admin/returns", "layout");
  revalidatePath("/account/orders", "layout");
}

/** Gift cards admin. */
export function invalidateGiftCards() {
  revalidatePath("/admin/coupons");
}

/** Support tickets. */
export function invalidateSupport(ticketId?: string) {
  revalidatePath("/admin/support", "layout");
  revalidatePath("/account/support", "layout");
  if (ticketId) {
    revalidatePath(`/admin/support/${ticketId}`);
    revalidatePath(`/account/support/${ticketId}`);
  }
}

/** Inventory stock levels (not zone geometry — use invalidateLocations). */
export function invalidateStock() {
  revalidatePath("/admin/stock");
  revalidatePath("/admin/products", "layout");
}
