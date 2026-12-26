import dotenv from "dotenv";

dotenv.config();

// Render assigns the public URL when the web service is created.
if (process.env.SERVE_CLIENT === "true" && process.env.RENDER_EXTERNAL_URL) {
  const origin = new URL(process.env.RENDER_EXTERNAL_URL).origin;
  process.env.APP_ORIGIN ||= origin;
  process.env.GOOGLE_CALLBACK_URL ||= `${origin}/api/auth/google/callback`;
}

export function requiredEnv(name: string): string {
  const value = process.env[name];

  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}
