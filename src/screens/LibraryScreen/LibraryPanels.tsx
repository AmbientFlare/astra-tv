import React from 'react';
import {FilterPanel} from './FilterPanel';
import type {LibraryPanelId} from './LibraryPills';
import type {LibraryFilters, LibrarySort, LibraryView} from './libraryQuery';
import {SearchPanel} from './SearchPanel';
import {SortPanel} from './SortPanel';
import type {useFilterValues} from './useFilterValues';
import type {useLibrarySearch} from './useLibrarySearch';

interface LibraryPanelsProps {
  /** The panel to show; none when null. */
  open: LibraryPanelId | null;
  onClose: () => void;
  search: ReturnType<typeof useLibrarySearch>;
  filters: LibraryFilters;
  filterValues: ReturnType<typeof useFilterValues>;
  onFiltersChange: (filters: LibraryFilters) => void;
  sort: LibrarySort;
  ascending: boolean;
  view: LibraryView;
  onSortChange: (next: {
    sort: LibrarySort;
    ascending: boolean;
    view: LibraryView;
  }) => void;
}

/** The panel the Search, Filter or Sort pill opened. */
export const LibraryPanels = ({
  open,
  onClose,
  search,
  filters,
  filterValues,
  onFiltersChange,
  sort,
  ascending,
  view,
  onSortChange,
}: LibraryPanelsProps) =>
  open === 'search' ? (
    <SearchPanel
      draft={search.draft}
      onChangeDraft={search.setDraft}
      onSubmit={() => {
        search.submit();
        onClose();
      }}
      onClear={search.clear}
      onClose={onClose}
    />
  ) : open === 'filter' ? (
    <FilterPanel
      filters={filters}
      genres={filterValues.genres}
      ratings={filterValues.ratings}
      decades={filterValues.decades}
      onChange={onFiltersChange}
      onClose={onClose}
    />
  ) : open === 'sort' ? (
    <SortPanel
      sort={sort}
      ascending={ascending}
      view={view}
      onChange={onSortChange}
      onClose={onClose}
    />
  ) : null;
