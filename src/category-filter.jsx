import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { CategoryIcon } from "./category-icons";
import { useI18n } from "./i18n";
import { CATEGORY_GROUPS, normalizeCategory } from "../shared/categories.js";

export function CategoryFilter({ value = [], onChange, counts = null, label = "Category", className = "", placeholder = "All categories" }) {
  const { t, formatCategory } = useI18n();
  const ui = (key, fallback) => {
    const dictKey = `categoryFilter.${key}`;
    const translated = t(dictKey);
    return translated && translated !== dictKey ? translated : fallback;
  };
  const groupName = (key, fallback) => {
    const dictKey = `categoryGroups.${key}`;
    const translated = t(dictKey);
    return translated && translated !== dictKey ? translated : fallback;
  };
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);
  const listRef = useRef(null);

  const hasCounts = Boolean(counts);
  const selected = useMemo(() => new Set((value || []).map((entry) => normalizeCategory(entry))), [value]);

  const groups = useMemo(
    () =>
      CATEGORY_GROUPS.map((group) => {
        const categories = group.categories
          .map((category) => ({ ...category, count: hasCounts ? Number(counts[category.key] || 0) : null }))
          .filter((category) => !hasCounts || category.count > 0);
        const total = categories.reduce((sum, category) => sum + (category.count || 0), 0);
        return { key: group.key, name: group.name, categories, total };
      }).filter((group) => group.categories.length),
    [counts, hasCounts],
  );

  const keyword = query.trim().toLowerCase();
  const visibleGroups = useMemo(() => {
    if (!keyword) return groups;
    return groups
      .map((group) => ({
        ...group,
        categories: group.categories.filter((category) =>
          `${category.name} ${group.name} ${category.keywords} ${category.key}`.toLowerCase().includes(keyword),
        ),
      }))
      .filter((group) => group.categories.length);
  }, [groups, keyword]);

  const selectedCount = selected.size;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) setOpen(false);
    };
    const handleKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const commit = (next) => onChange?.([...next]);

  const toggleCategory = (key) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    commit(next);
  };

  const toggleGroup = (group) => {
    const keys = group.categories.map((category) => category.key);
    const allSelected = keys.every((key) => selected.has(key));
    const next = new Set(selected);
    if (allSelected) for (const key of keys) next.delete(key);
    else for (const key of keys) next.add(key);
    commit(next);
  };

  const handleListKeyDown = (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = Array.from(listRef.current?.querySelectorAll("[data-filter-item]") || []);
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement);
    let nextIndex;
    if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    else if (event.key === "ArrowDown") nextIndex = currentIndex < 0 || currentIndex >= items.length - 1 ? 0 : currentIndex + 1;
    else nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
    event.preventDefault();
    items[nextIndex]?.focus();
  };

  const summary = selectedCount === 0
    ? placeholder
    : selectedCount === 1
      ? formatCategory([...selected][0])
      : ui("count", "{count} categories").replace("{count}", String(selectedCount));

  return (
    <div className={`category-filter ${open ? "is-open" : ""} ${className}`.trim()} ref={containerRef}>
      <button
        type="button"
        className="category-filter-trigger"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${label}: ${summary}`}
      >
        <span className="category-filter-trigger-text">
          <span className="category-filter-label">{label}</span>
          <span className="category-filter-value" title={summary}>{summary}</span>
        </span>
        {selectedCount ? (
          <span className="category-filter-badge" aria-hidden="true">{selectedCount}</span>
        ) : null}
        <ChevronDown size={15} className={`category-filter-chevron${open ? " is-open" : ""}`} aria-hidden="true" />
      </button>

      {open ? (
        <div className="category-filter-popover">
          <div className="category-filter-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={ui("searchPlaceholder", "Search categories or groups…")}
              aria-label={ui("searchPlaceholder", "Search categories or groups")}
              autoFocus
            />
          </div>
          <div className="category-filter-list" ref={listRef} onKeyDown={handleListKeyDown}>
            {visibleGroups.length ? (
              visibleGroups.map((group) => {
                const groupSelected = group.categories.filter((category) => selected.has(category.key)).length;
                const allSelected = groupSelected === group.categories.length && group.categories.length > 0;
                return (
                  <div className="category-filter-group" key={group.key}>
                    <button
                      type="button"
                      className={`category-filter-group-head${allSelected ? " is-all" : ""}${groupSelected ? " is-some" : ""}`}
                      data-filter-item
                      onClick={() => toggleGroup(group)}
                      aria-pressed={allSelected}
                    >
                      <span className={`category-filter-tick${allSelected ? " is-on" : ""}`} aria-hidden="true">
                        {allSelected ? <Check size={12} /> : groupSelected ? <span className="category-filter-dash" /> : null}
                      </span>
                      <span className="category-filter-group-name">{groupName(group.key, group.name)}</span>
                      {hasCounts ? <span className="category-filter-group-count">{group.total}</span> : null}
                    </button>
                    <div className="category-filter-group-items">
                      {group.categories.map((category) => {
                        const isSelected = selected.has(category.key);
                        return (
                          <button
                            key={category.key}
                            type="button"
                            className={`category-filter-item${isSelected ? " is-selected" : ""}`}
                            data-filter-item
                            aria-pressed={isSelected}
                            onClick={() => toggleCategory(category.key)}
                          >
                            <span className={`category-filter-tick${isSelected ? " is-on" : ""}`} aria-hidden="true">
                              {isSelected ? <Check size={12} /> : null}
                            </span>
                            <span className="category-filter-item-icon" aria-hidden="true">
                              <CategoryIcon category={category.key} size={15} />
                            </span>
                            <span className="category-filter-item-name">{formatCategory(category.key)}</span>
                            {hasCounts ? <span className="category-filter-item-count">{category.count}</span> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="category-filter-empty">{ui("empty", "No categories match your search.")}</p>
            )}
          </div>
          <div className="category-filter-foot">
            <button type="button" className="text-button" onClick={() => commit(new Set())} disabled={!selectedCount}>
              {ui("clear", "Clear")}
            </button>
            <button type="button" className="category-filter-done" onClick={() => setOpen(false)}>
              {ui("done", "Done")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
