import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser } from '@/shared/types/user.types';

/**
 * Client-side auth state: WHO is signed in. The tokens stay in `infrastructure/api/token-storage` (the HTTP layer reads
 * them directly); this slice mirrors the stored user so components re-render on login / logout.
 * `ready` is false until the browser storage has been read (avoids a logged-out flash on first paint).
 */
export interface AuthState {
  user: AuthUser | null;
  ready: boolean;
}

export const initialAuthState: AuthState = { user: null, ready: false };

const authSlice = createSlice({
  name: 'auth',
  initialState: initialAuthState,
  reducers: {
    sessionLoaded(state, action: PayloadAction<AuthUser | null>) {
      state.user = action.payload;
      state.ready = true;
    },
  },
});

export const { sessionLoaded } = authSlice.actions;
export default authSlice.reducer;
