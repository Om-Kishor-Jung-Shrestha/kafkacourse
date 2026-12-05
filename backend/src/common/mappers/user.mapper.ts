export class UserMapper {
  static toDto(user: any) {
    const { password, refreshTokens: _refreshTokens, googleId, ...safe } = user;
    return {
      ...safe,
      hasPassword: !!password,
      googleLinked: !!googleId || safe.authProvider === 'GOOGLE' || safe.authProvider === 'BOTH',
    };
  }
}
