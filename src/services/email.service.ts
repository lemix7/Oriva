import { Resend } from "resend";
import { requiredEnv } from "../config/env.ts";
import { UnrecoverableError } from "bullmq";

const resend = new Resend(requiredEnv("RESEND_API_KEY"));

function escapeHtml(value: string) {
  const entities: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, character => entities[character]!);
}

async function sendRegistrationEmail(
  payload: { to: string; subject: string; html: string },
  idempotencyKey: string,
) {
  const { data, error } = await resend.emails.send(
    { from: requiredEnv("EMAIL_FROM"), ...payload },
    { signal: AbortSignal.timeout(5000), idempotencyKey },
  );

  if (error) {
    const retryable =
      error.statusCode === null ||
      error.statusCode === 408 ||
      error.name === "rate_limit_exceeded" ||
      error.name === "concurrent_idempotent_requests" ||
      (error.statusCode !== null && error.statusCode >= 500);
    if (!retryable) throw new UnrecoverableError(error.message);
    throw new Error(error.message);
  }
  if (!data) throw new Error("Email provider returned no result");
  return data;
}

export function sendWelcomeEmail(name: string, email: string, idempotencyKey: string) {
  return sendRegistrationEmail({
    to: email,
    subject: "Welcome to Oriva!",
    html: `<p>Hi ${escapeHtml(name)},</p>
      <p>Welcome to Oriva! Your account has been created successfully.</p>
      <p>You can now create workspaces, manage projects, and collaborate with your team.</p>
      <p>We're glad you're here!<br />The Oriva Team</p>`,
  }, idempotencyKey);
}

export function sendAdminRegistrationEmail(name: string, email: string, idempotencyKey: string) {
  return sendRegistrationEmail({
    to: requiredEnv("ADMIN_EMAIL"),
    subject: "New user registered on Oriva",
    html: `<p>A new user has registered on Oriva.</p>
      <p>Name: ${escapeHtml(name)}<br />Email: ${escapeHtml(email)}</p>`,
  }, idempotencyKey);
}

// Handle registration jobs already queued before the welcome email was added.
const newUserEmail = (name: string, idempotencyKey: string) =>
  sendRegistrationEmail({
    to: requiredEnv("ADMIN_EMAIL"),
    subject: "New user registered on Oriva",
    html: `<p>A new user has registered on Oriva.</p><p>Name: ${escapeHtml(name)}</p>`,
  }, idempotencyKey);

export async function sendInvitationEmail(
  email: string,
  token: string,
  idempotencyKey: string,
) {
  const invitationUrl = new URL("/accept-invitation", requiredEnv("APP_ORIGIN"));
  invitationUrl.searchParams.set("token", token);

  const { data, error } = await resend.emails.send(
    {
      from: requiredEnv("EMAIL_FROM"),
      to: email,
      subject: "You're invited to an Oriva workspace",
      text: [
        "You have been invited to join an Oriva workspace.",
        "Sign in with this email address to accept.",
        `Accept the invitation: ${invitationUrl.href}`,
        "This invitation expires in seven days.",
      ].join("\n\n"),
    },
    {
      signal: AbortSignal.timeout(5000),
      idempotencyKey,
    },
  );

  if (error) {
    const retryable =
      error.statusCode === null ||
      error.statusCode === 408 ||
      error.name === "rate_limit_exceeded" ||
      error.name === "concurrent_idempotent_requests" ||
      (error.statusCode !== null && error.statusCode >= 500);

    if (!retryable) {
      throw new UnrecoverableError(error.message);
    }

    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Email provider returned no result");
  }

  return data;
}

export async function sendPasswordResetEmail(
  email: string,
  token: string,
  idempotencyKey: string,
) {
  const resetUrl = new URL("/reset-password", requiredEnv("APP_ORIGIN"));
  resetUrl.searchParams.set("token", token);

  const { data, error } = await resend.emails.send(
    {
      from: requiredEnv("EMAIL_FROM"),
      to: email,
      subject: "Reset your Oriva password",
      text: [
        "We received a request to reset your password.",
        `Open this link to choose a new password: ${resetUrl.href}`,
        "This link expires 15 minutes after it was requested.",
        "If you did not request this, you can ignore this email.",
      ].join("\n\n"),
    },
    {
      signal: AbortSignal.timeout(5000),
      idempotencyKey,
    },
  );

  if (error) {
    const retryable =
      error.statusCode === null ||
      error.statusCode === 408 ||
      error.name === "rate_limit_exceeded" ||
      error.name === "concurrent_idempotent_requests" ||
      (error.statusCode !== null && error.statusCode >= 500);

    if (!retryable) {
      throw new UnrecoverableError(error.message);
    }

    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Email provider returned no result");
  }

  return data;
}

export default newUserEmail;
