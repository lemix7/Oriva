import * as oauth from "oauth4webapi";
import { requiredEnv } from "../config/env.ts";

export const googleIssuer = new URL("https://accounts.google.com");
export const googleScopes = ["openid", "email", "profile"];

export function getGoogleOAuthConfig() {
  return {
    client: {
      client_id: requiredEnv("GOOGLE_CLIENT_ID"),
    },
    clientAuth: oauth.ClientSecretPost(requiredEnv("GOOGLE_CLIENT_SECRET")),
    redirectUri: requiredEnv("GOOGLE_CALLBACK_URL"),
    scopes: googleScopes,
  };
}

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
  const { client, clientAuth, redirectUri } = getGoogleOAuthConfig();
  const server = await discoverGoogleAuthorizationServer();

  const params = oauth.validateAuthResponse(
    server,
    client,
    callbackUrl,
    state,
  );

  const response = await oauth.authorizationCodeGrantRequest(
    server,
    client,
    clientAuth,
    params,
    redirectUri,
    codeVerifier,
  );

  const result = await oauth.processAuthorizationCodeResponse(
    server,
    client,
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
