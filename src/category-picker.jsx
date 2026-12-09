import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Search, X } from "lucide-react";
import { CategoryIcon } from "./category-icons";
import { useI18n } from "./i18n";
import {
  CATEGORY_GROUPS,
  DEFAULT_CATEGORY_KEY,
  categoryGroup,
  categoryOf,
  groupLabel,
  normalizeCategory,
} from "../shared/categories.js";

export function CategoryPicker({ value, onChange, description, onDescriptionChange }) {
  const { t } = useI18n();
  const label = (key, fallback) => {
    const dictKey = `categoryPicker.${key}`;
    const translated = t(dictKey);
    return translated && translated !== dictKey ? translated : fallback;
  };
  const groupName = (key, fallback) => {
    const dictKey = `categoryGroups.${key}`;
    const translated = t(dictKey);
    return translated && translated !== dictKey ? translated : fallback;
  };
  const categoryName = (category) => {
    const dictKey = `categories.${category.key}`;
    const translated = t(dictKey);
    return translated && translated !== dictKey ? translated : category.name;
  };
  const selectedKey = normalizeCategory(value);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(() => {
    const selectedGroup = categoryGroup(selectedKey);
    const isNarrow = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 720px)").matches;
    return new Set(isNarrow ? [selectedGroup] : CATEGORY_GROUPS.map((group) => group.key));
  });
  const gridRef = useRef(null);

  useEffect(() => {
    const selectedGroup = categoryGroup(selectedKey);
    setExpanded((previous) => (previous.has(selectedGroup) ? previous : new Set([...previous, selectedGroup])));
  }, [selectedKey]);

  const keyword = query.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!keyword) return null;
    const result = new Map();
    for (const group of CATEGORY_GROUPS) {
      const found = group.categories.filter((category) => {
        const haystack = `${category.name} ${categoryName(category)} ${group.name} ${groupName(group.key, group.name)} ${category.keywords} ${category.key}`.toLowerCase();
        return haystack.includes(keyword);
      });
      if (found.length) result.set(group.key, found);
    }
    return result;
  }, [keyword, t]);

  const visibleGroups = useMemo(() => {
    if (searchMatches) {
      return CATEGORY_GROUPS
        .filter((group) => searchMatches.has(group.key))
        .map((group) => ({ group, categories: searchMatches.get(group.key), forcedOpen: true }));
    }
    return CATEGORY_GROUPS.map((group) => ({ group, categories: group.categories, forcedOpen: expanded.has(group.key) }));
  }, [searchMatches, expanded]);

  const renderedKeys = useMemo(
    () => visibleGroups.flatMap((entry) => (entry.forcedOpen ? entry.categories.map((category) => category.key) : [])),
    [visibleGroups],
  );
  const focusableKey = renderedKeys.includes(selectedKey) ? selectedKey : renderedKeys[0];

  const selectCategory = (key) => {
    onChange(key);
    if (key !== DEFAULT_CATEGORY_KEY && description) onDescriptionChange("");
  };

  const toggleGroup = (groupKey) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const handleKeyDown = (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const options = Array.from(gridRef.current?.querySelectorAll("[data-category-option]") || []);
    if (!options.length) return;
    const currentIndex = options.indexOf(document.activeElement);
    let nextIndex;
    if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = options.length - 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = currentIndex <= 0 ? options.length - 1 : currentIndex - 1;
    else nextIndex = currentIndex < 0 || currentIndex >= options.length - 1 ? 0 : currentIndex + 1;
    event.preventDefault();
    options[nextIndex]?.focus();
  };

  return (
    <div className="category-picker-body">
      <div className="category-selected-summary">
        <span className="category-selected-label">{label("selectedLabel", "Selected")}</span>
        <span className="category-selected-value">
          <span className="category-option-icon"><CategoryIcon category={selectedKey} size={16} /></span>
          <strong>{categoryName(categoryOf(selectedKey))}</strong>
          <span className="category-selected-group">{groupName(categoryGroup(selectedKey), groupLabel(categoryGroup(selectedKey)))}</span>
        </span>
      </div>

      <div className="category-picker-search">
        <Search size={15} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={label("searchPlaceholder", "Search categories or products…")}
          aria-label={label("searchLabel", "Search product categories")}
        />
        {query ? (
          <button type="button" className="category-picker-search-clear" onClick={() => setQuery("")} aria-label={label("clearSearch", "Clear search")}>
            <X size={14} />
          </button>
        ) : null}
      </div>

      {keyword && visibleGroups.length === 0 ? (
        <div className="category-empty-state">
          <p>{(label("empty", "No categories match “{query}”.")).replace("{query}", query.trim())}</p>
          <button type="button" className="category-empty-action" onClick={() => { selectCategory(DEFAULT_CATEGORY_KEY); setQuery(""); }}>
            {label("emptyAction", "Select Other / General Retail")}
          </button>
        </div>
      ) : (
        <div className="category-groups" role="radiogroup" aria-label="Product category" ref={gridRef} onKeyDown={handleKeyDown}>
          {visibleGroups.map(({ group, categories, forcedOpen }) => {
            const open = forcedOpen || expanded.has(group.key);
            return (
              <section className="category-group" key={group.key}>
                <button
                  type="button"
                  className={`category-group-header${open ? " is-open" : ""}`}
                  onClick={() => toggleGroup(group.key)}
                  aria-expanded={open}
                >
                  <ChevronRight size={15} className="category-group-chevron" aria-hidden="true" />
                  <span className="category-group-name">{groupName(group.key, group.name)}</span>
                  <span className="category-group-count">{categories.length}</span>
                  {categories.some((category) => category.key === selectedKey) ? <Check size={14} className="category-group-check" /> : null}
                </button>
                {open ? (
                  <div className="category-picker-grid">
                    {categories.map((category) => {
                      const selected = category.key === selectedKey;
                      return (
                        <button
                          key={category.key}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          tabIndex={category.key === focusableKey ? 0 : -1}
                          data-category-option={category.key}
                          className={`category-option${selected ? " is-selected" : ""}`}
                          onClick={() => selectCategory(category.key)}
                        >
                          <span className="category-option-icon"><CategoryIcon category={category.key} size={16} /></span>
                          <span className="category-option-label">{categoryName(category)}</span>
                          {selected ? <Check size={14} className="category-option-check" /> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      {selectedKey === DEFAULT_CATEGORY_KEY ? (
        <label className="category-other-field">
          <span className="preset-label">{label("describeLabel", "Describe the product type")} <span className="optional-badge">{label("optional", "Optional")}</span></span>
          <input
            value={description}
            maxLength={160}
            onChange={(event) => onDescriptionChange(event.target.value)}
            placeholder={label("describePlaceholder", "e.g. Household plasticware, gift items")}
          />
          <small>{label("describeHelp", "Shown on the customer scan page and kept with the product.")}</small>
        </label>
      ) : null}
    </div>
  );
}
