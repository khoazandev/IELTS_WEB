// JWT Configuration
function requireSecret(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required JWT environment variable: ${name}. Refusing to start without an explicit secret.`
    );
  }
  return value;
}

const accessTokenSecret = requireSecret("JWT_ACCESS_SECRET");
const refreshTokenSecret = requireSecret("JWT_REFRESH_SECRET");

const jwtConfig = {
  accessTokenSecret,
  refreshTokenSecret,
  // Kept at "24h" because no refresh-token exchange endpoint (/api/auth/refresh)
  // or client token-refresh flow is implemented yet. Reduce to "15m" once refresh flow exists.
  accessTokenExpiry: "24h",
  refreshTokenExpiry: "30d",
};

module.exports = { jwtConfig };
