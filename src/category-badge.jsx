import React from "react";
import { CategoryIcon } from "./category-icons";
import { useI18n } from "./i18n";
import { categoryGroup, groupLabel, normalizeCategory } from "../shared/categories.js";

export function CategoryBadge({ category, size = 13, showGroup = false, className = "", title }) {
  const { formatCategory } = useI18n();
  const key = normalizeCategory(category);
  const name = typeof formatCategory === "function" ? formatCategory(key) : key;
  const label = title ?? (showGroup ? `${name} · ${groupLabel(categoryGroup(key))}` : name);
  return (
    <span className={`category-badge${className ? ` ${className}` : ""}`.trim()} title={label}>
      <CategoryIcon category={key} size={size} aria-hidden="true" />
      <span className="category-badge-name">{name}</span>
      {showGroup ? <span className="category-badge-group">{groupLabel(categoryGroup(key))}</span> : null}
    </span>
  );
}
