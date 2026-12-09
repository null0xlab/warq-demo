/**
 * Category-aware SQL search predicate shared by the analytics and product
 * ranking queries. A stored category key is expanded to its display name, group
 * name and example keywords, so a free-text search for "phone" or
 * "mobile & computing" matches every record in that category without hardcoding
 * a second category list outside shared/categories.js.
 */
import { CATEGORIES } from '../../shared/categories.js';

const CATEGORY_SEARCH_VALUES = CATEGORIES
  .map((category) => {
    const haystack = `${category.name} ${category.groupName} ${category.keywords} ${category.key}`
      .toLowerCase()
      .replace(/'/g, "''");
    return `('${category.key}', '${haystack}')`;
  })
  .join(', ');

export function categorySearchCondition(alias, param) {
  return `EXISTS (SELECT 1 FROM (VALUES ${CATEGORY_SEARCH_VALUES}) AS cat_search(cat_key, cat_haystack) WHERE cat_search.cat_key = LOWER(COALESCE(${alias}.category, 'general_retail')) AND cat_search.cat_haystack LIKE ${param})`;
}
