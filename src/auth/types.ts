export interface AuthConfig {
  jwtSecret: string;
  accessTokenExpiry: number; // 3600 (1 jam)
  refreshTokenExpiry: number; // 604800 (7 hari)
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface JWTPayload {
  sub: string; // user ID
  iat: number;
  exp: number;
  type: 'access' | 'refresh';
}
