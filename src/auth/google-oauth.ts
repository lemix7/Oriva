import * as oauth from "oauth4webapi";
import { requiredEnv } from "../config/env.ts";

export const googleIssuer = new URL("https://accounts.google.com");

export const googleClient = {
  client_id: requiredEnv("GOOGLE_CLIENT_ID"),
};

export const googleClientAuth = oauth.ClientSecretPost(
  requiredEnv("GOOGLE_CLIENT_SECRET"),
);

export const googleRedirectUri = requiredEnv("GOOGLE_CALLBACK_URL");
export const googleScopes = ["openid", "email", "profile"];

export async function discoverGoogleAuthorizationServer() {
  const response = await oauth.discoveryRequest(googleIssuer);
  return oauth.processDiscoveryResponse(googleIssuer, response);
}

export async function verifyGoogleCallback(
  callbackUrl: URL,
  state: string,
  codeVerifier: string,
  nonce: string,
) {
  const server = await discoverGoogleAuthorizationServer();

  const params = oauth.validateAuthResponse(
    server,
    googleClient,
    callbackUrl,
    state,
  );

  const response = await oauth.authorizationCodeGrantRequest(
    server,
    googleClient,
    googleClientAuth,
    params,
    googleRedirectUri,
    codeVerifier,
  );

  const result = await oauth.processAuthorizationCodeResponse(
    server,
    googleClient,
    response,
    {
      expectedNonce: nonce,
      requireIdToken: true,
    },
  );

  const claims = oauth.getValidatedIdTokenClaims(result);

  if (
    !claims ||
    typeof claims.sub !== "string" ||
    typeof claims.email !== "string" ||
    claims.email_verified !== true
  ) {
    throw new Error("Google did not return a verified account");
  }

  return {
    providerUserId: claims.sub,
    email: claims.email,
    name: typeof claims.name === "string" ? claims.name : null,
  };
}
