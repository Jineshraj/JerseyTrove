import { useState } from "react";
import { useSearchParams } from "react-router-dom";

// Shared filter + sort logic for product lists
const useProductFilters = () => {
  const [searchParams] = useSearchParams();

  // User selections initialized from URL query params if present
  const [filters, setFilters] = useState(() => {
    const fitVal = searchParams.get("fitType");
    const collarVal = searchParams.get("collarType");
    const qualityVal = searchParams.get("quality");

    return {
      fitType: fitVal ? [fitVal] : [],
      collarType: collarVal ? [collarVal] : [],
      quality: qualityVal ? [qualityVal] : [],
    };
  });

  // Optional category filter (Retro, Club, National Team, Current, etc.)
  const [category, setCategory] = useState(() => searchParams.get("category") || "");

  // Optional team / search keyword filter (e.g., Real Madrid, Barcelona)
  const [teamSearch, setTeamSearch] = useState(() => searchParams.get("team") || searchParams.get("search") || "");

  const [sortBy, setSortBy] = useState("");

  // Adjust selections when the URL query string changes (e.g. footer links).
  // Done during render instead of an effect to avoid a cascading render.
  const searchKey = searchParams.toString();
  const [prevSearchKey, setPrevSearchKey] = useState(searchKey);

  if (searchKey !== prevSearchKey) {
    setPrevSearchKey(searchKey);
    setFilters({
      fitType: searchParams.get("fitType")
        ? [searchParams.get("fitType")]
        : [],
      collarType: searchParams.get("collarType")
        ? [searchParams.get("collarType")]
        : [],
      quality: searchParams.get("quality")
        ? [searchParams.get("quality")]
        : [],
    });
    setCategory(searchParams.get("category") || "");
    setTeamSearch(searchParams.get("team") || searchParams.get("search") || "");
  }

  // Toggle a single filter value in a group
  const toggleFilter = (group, value) => {
    setFilters((prev) => ({
      ...prev,
      [group]: prev[group].includes(value)
        ? prev[group].filter((item) => item !== value)
        : [...prev[group], value],
    }));
  };

  // Reset all filter selections
  const clearFilters = () => {
    setFilters({ fitType: [], collarType: [], quality: [] });
    setCategory("");
    setTeamSearch("");
  };

  // Apply filters + sort to any product list
  const applyFilters = (products) => {
    let result = [...products];

    // Filter by category (e.g. Club, Retro, National Team)
    if (category) {
      result = result.filter((item) =>
        Array.isArray(item.categories)
          ? item.categories.some((c) => String(c).toLowerCase() === category.toLowerCase())
          : item.category
            ? String(item.category).toLowerCase() === category.toLowerCase()
            : false,
      );
    }

    // Filter by specific team / search keyword (e.g. Real Madrid)
    if (teamSearch) {
      const q = teamSearch.toLowerCase().trim();
      result = result.filter(
        (item) =>
          (item.team && String(item.team).toLowerCase().includes(q)) ||
          (item.name && String(item.name).toLowerCase().includes(q)),
      );
    }

    if (filters.fitType.length > 0) {
      result = result.filter((item) => filters.fitType.includes(item.fitType));
    }

    if (filters.collarType.length > 0) {
      result = result.filter((item) =>
        filters.collarType.includes(item.collarType),
      );
    }

    if (filters.quality.length > 0) {
      result = result.filter((item) => filters.quality.includes(item.quality));
    }

    if (sortBy === "price-low") {
      result.sort((a, b) => (a.price || 0) - (b.price || 0));
    }

    if (sortBy === "price-high") {
      result.sort((a, b) => (b.price || 0) - (a.price || 0));
    }

    if (sortBy === "newest") {
      result.sort((a, b) => {
        const aDate = new Date(a.createdAt || a.lastVerifiedDate || 0);
        const bDate = new Date(b.createdAt || b.lastVerifiedDate || 0);
        return bDate - aDate;
      });
    }

    return result;
  };

  // Shared filter state + helpers
  return {
    filters,
    category,
    setCategory,
    teamSearch,
    setTeamSearch,
    sortBy,
    setSortBy,
    toggleFilter,
    clearFilters,
    applyFilters,
  };
};

export default useProductFilters;
