import "./env.ts";

function redisConnection() {
  if (!process.env.REDIS_URL) {
    return {
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: Number(process.env.REDIS_PORT || "6379"),
    };
  }

  const url = new URL(process.env.REDIS_URL);
  if (!["redis:", "rediss:"].includes(url.protocol)) {
    throw new Error("REDIS_URL must use redis:// or rediss://");
  }

  return {
    host: url.hostname,
    port: Number(url.port || "6379"),
    ...(url.username && { username: decodeURIComponent(url.username) }),
    ...(url.password && { password: decodeURIComponent(url.password) }),
    ...(url.protocol === "rediss:" && { tls: {} }),
  };
}

export default redisConnection();
