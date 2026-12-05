import { makeStore } from '..';
import { sessionLoaded } from '../slices/auth.slice';
import { couponChanged, persistCoupon, readStoredCoupon } from '../slices/checkout.slice';
import { setDashboardMenuOpen, setSiteMenuOpen, toggleDashboardMenu } from '../slices/ui.slice';

describe('store', () => {
  it('each makeStore() call returns an isolated store', () => {
    const a = makeStore(); const b = makeStore();
    a.dispatch(setDashboardMenuOpen(true));
    expect(a.getState().ui.dashboardMenuOpen).toBe(true);
    expect(b.getState().ui.dashboardMenuOpen).toBe(false);
  });
  it('includes the RTK Query reducer', () => expect(makeStore().getState()).toHaveProperty('api'));
});

describe('auth slice', () => {
  it('starts not-ready and becomes ready once the session is loaded (also when signed out)', () => {
    const s = makeStore();
    expect(s.getState().auth).toEqual({ user: null, ready: false });
    s.dispatch(sessionLoaded(null));
    expect(s.getState().auth).toEqual({ user: null, ready: true });
    s.dispatch(sessionLoaded({ id: 'u1', email: 'a@b.co', role: 'USER' }));
    expect(s.getState().auth.user?.id).toBe('u1');
  });
});

describe('ui slice', () => {
  it('toggles and sets the dashboard / site menus', () => {
    const s = makeStore();
    s.dispatch(toggleDashboardMenu());
    expect(s.getState().ui.dashboardMenuOpen).toBe(true);
    s.dispatch(toggleDashboardMenu());
    expect(s.getState().ui.dashboardMenuOpen).toBe(false);
    s.dispatch(setSiteMenuOpen(true));
    expect(s.getState().ui.siteMenuOpen).toBe(true);
  });
});

describe('checkout slice', () => {
  beforeEach(() => sessionStorage.clear());
  it('keeps the applied coupon and persists it for the browser session', () => {
    const s = makeStore();
    s.dispatch(couponChanged('SAVE20'));
    persistCoupon('SAVE20');
    expect(s.getState().checkout.coupon).toBe('SAVE20');
    expect(readStoredCoupon()).toBe('SAVE20');
    persistCoupon('');
    expect(readStoredCoupon()).toBe('');
  });
});
