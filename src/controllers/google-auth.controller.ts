import type { Request, Response } from "express";
import * as oauth from "oauth4webapi";
import {
  discoverGoogleAuthorizationServer,
  getGoogleOAuthConfig,
  verifyGoogleCallback,
} from "../auth/google-oauth.ts";
import { signInWithGoogle } from "../services/social-auth.service.ts";
import { setRefreshCookie } from "../auth/refresh-cookie.ts";
import { AppError } from "../shared/app-error.ts";
import { requiredEnv } from "../config/env.ts";

const callbackCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/auth/google/callback",
  maxAge: 10 * 60 * 1000,
};

export async function startGoogleSignIn(_req: Request, res: Response) {
  const googleConfig = getGoogleOAuthConfig();
  const state = oauth.generateRandomState();
  const nonce = oauth.generateRandomNonce();
  const codeVerifier = oauth.generateRandomCodeVerifier();
  const codeChallenge = await oauth.calculatePKCECodeChallenge(codeVerifier);
  const server = await discoverGoogleAuthorizationServer();

  res.cookie("google_oauth_state", state, callbackCookieOptions);
  res.cookie("google_oauth_nonce", nonce, callbackCookieOptions);
  res.cookie("google_oauth_verifier", codeVerifier, callbackCookieOptions);

  const url = new URL(server.authorization_endpoint!);
  url.searchParams.set("client_id", googleConfig.client.client_id);
  url.searchParams.set("redirect_uri", googleConfig.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", googleConfig.scopes.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  return res.redirect(url.toString());
}

export async function finishGoogleSignIn(req: Request, res: Response) {
  const state = req.cookies?.google_oauth_state;
  const nonce = req.cookies?.google_oauth_nonce;
  const codeVerifier = req.cookies?.google_oauth_verifier;

  const clearOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/auth/google/callback",
  };

  res.clearCookie("google_oauth_state", clearOptions);
  res.clearCookie("google_oauth_nonce", clearOptions);
  res.clearCookie("google_oauth_verifier", clearOptions);

  if (
    typeof state !== "string" ||
    typeof nonce !== "string" ||
    typeof codeVerifier !== "string"
  ) {
    throw new AppError(
      400,
      "INVALID_GOOGLE_CALLBACK",
      "Google sign-in could not be completed",
    );
  }

  const { redirectUri } = getGoogleOAuthConfig();
  const callbackUrl = new URL(req.originalUrl, redirectUri);
  const profile = await verifyGoogleCallback(
    callbackUrl,
    state,
    codeVerifier,
    nonce,
  );

  const session = await signInWithGoogle(profile);

  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  res.set("Cache-Control", "no-store");

  const appOrigin = new URL(requiredEnv("APP_ORIGIN")).origin;
  const token = JSON.stringify(session.accessToken);
  const targetOrigin = JSON.stringify(appOrigin);

  return res.status(200).type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Oriva sign-in</title></head>
<body><p>Google sign-in complete. This window will close.</p>
<script>
  if (window.opener) {
    window.opener.postMessage({ type: "ORIVA_GOOGLE_SIGN_IN_SUCCESS", token: ${token} }, ${targetOrigin});
    window.close();
  } else {
    document.body.textContent = "Google sign-in complete. You can close this window.";
  }
</script></body></html>`);
}
