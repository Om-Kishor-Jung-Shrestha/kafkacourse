import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/** The coupon code the shopper applied; persisted for the browser session so it survives cart → checkout. */
export interface CheckoutState {
  coupon: string;
}

const STORAGE_KEY = 'mh_coupon';

export const readStoredCoupon = (): string => {
  try { return sessionStorage.getItem(STORAGE_KEY) ?? ''; } catch { return ''; }
};
export const persistCoupon = (code: string) => {
  try {
    if (code) sessionStorage.setItem(STORAGE_KEY, code);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* storage unavailable */ }
};

const checkoutSlice = createSlice({
  name: 'checkout',
  initialState: { coupon: '' } as CheckoutState,
  reducers: {
    couponChanged(state, action: PayloadAction<string>) {
      state.coupon = action.payload;
    },
  },
});

export const { couponChanged } = checkoutSlice.actions;
export default checkoutSlice.reducer;
