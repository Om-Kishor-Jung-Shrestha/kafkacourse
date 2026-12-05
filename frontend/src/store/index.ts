import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { baseApi } from '@/infrastructure/api/base-api';
import authReducer from './slices/auth.slice';
import checkoutReducer from './slices/checkout.slice';
import uiReducer from './slices/ui.slice';

const rootReducer = combineReducers({
  ui: uiReducer,
  auth: authReducer,
  checkout: checkoutReducer,
  [baseApi.reducerPath]: baseApi.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

/** Store FACTORY (not a module singleton): every server request / test gets its own isolated store. */
export const makeStore = (preloadedState?: Partial<RootState>) =>
  configureStore({
    reducer: rootReducer,
    preloadedState,
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(baseApi.middleware),
  });

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
