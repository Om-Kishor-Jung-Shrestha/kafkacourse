import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { userApi } from '../api/user-api';

describe('user api', () => {
  it('updateProfile PATCHes the name', async () => {
    let body: unknown;
    server.use(http.patch(`${API}/api/auth/profile`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 'u1', firstName: 'Ada' }); }));
    const res: any = await makeStore().dispatch(userApi.endpoints.updateProfile.initiate({ firstName: 'Ada', lastName: 'L' }));
    expect(body).toEqual({ firstName: 'Ada', lastName: 'L' });
    expect(res.data.firstName).toBe('Ada');
  });
  it('changePassword sends the current and new password', async () => {
    let body: unknown;
    server.use(http.patch(`${API}/api/auth/password`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1' } }); }));
    await makeStore().dispatch(userApi.endpoints.changePassword.initiate({ currentPassword: 'Old1', newPassword: 'New12345' }));
    expect(body).toEqual({ currentPassword: 'Old1', newPassword: 'New12345' });
  });
  it('setPassword POSTs to /password/set with NO current password', async () => {
    let body: any;
    server.use(http.post(`${API}/api/auth/password/set`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1', hasPassword: true } }, { status: 201 }); }));
    await makeStore().dispatch(userApi.endpoints.setPassword.initiate({ newPassword: 'New12345', confirmPassword: 'New12345' }));
    expect(body).toEqual({ newPassword: 'New12345', confirmPassword: 'New12345' });
    expect(body).not.toHaveProperty('currentPassword');
  });
  it('unlinkGoogle uses DELETE /api/auth/google', async () => {
    let hit = '';
    server.use(http.delete(`${API}/api/auth/google`, ({ request }) => { hit = request.method; return HttpResponse.json({ id: 'u1' }); }));
    await makeStore().dispatch(userApi.endpoints.unlinkGoogle.initiate());
    expect(hit).toBe('DELETE');
  });
});
