import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/** Client-only UI state that several distant components need to share. */
export interface UiState {
  /** Mobile drawer with the dashboard menu. */
  dashboardMenuOpen: boolean;
  /** Mobile drawer with the public site menu. */
  siteMenuOpen: boolean;
}

export const initialUiState: UiState = { dashboardMenuOpen: false, siteMenuOpen: false };

const uiSlice = createSlice({
  name: 'ui',
  initialState: initialUiState,
  reducers: {
    setDashboardMenuOpen(state, action: PayloadAction<boolean>) {
      state.dashboardMenuOpen = action.payload;
    },
    toggleDashboardMenu(state) {
      state.dashboardMenuOpen = !state.dashboardMenuOpen;
    },
    setSiteMenuOpen(state, action: PayloadAction<boolean>) {
      state.siteMenuOpen = action.payload;
    },
  },
});

export const { setDashboardMenuOpen, toggleDashboardMenu, setSiteMenuOpen } = uiSlice.actions;
export default uiSlice.reducer;
