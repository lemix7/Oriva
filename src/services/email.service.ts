import { Resend } from "resend";
import { requiredEnv } from "../config/env.ts";
import { UnrecoverableError } from "bullmq";

const resend = new Resend(requiredEnv("RESEND_API_KEY"));

const newUserEmail = async function (
  user_name: string,
  idempotencyKey: string,
) {
  const email = "ahmedgeger@gmail.com";
  const from = "My App <onboarding@resend.dev>";
  const safeUserName = user_name.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character]!;
  });

  const payload = {
    from,
    to: email,
    subject: "New user registration notification",
    html: `
      <h1>New user registered</h1>
      <p>Hello Ahmad,</p>
      <p>A new user, <strong>${safeUserName}</strong>, has successfully created an account in your application.</p>
      <p>This is an automated notification for your records. No action is required.</p>
      <p>Best regards,<br />My App Notifications</p>
    `,
  };

  const { data, error } = await resend.emails.send(payload, {
    signal: AbortSignal.timeout(5000),
    idempotencyKey,
  });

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
};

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
