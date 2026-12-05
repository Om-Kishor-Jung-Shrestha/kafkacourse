export interface SocialState {
  hasPassword: boolean;
  google: { enabled: boolean; linked: boolean; email: string | null; name: string | null; picture: string | null; linkedAt: string | null; canDisconnect: boolean };
}
