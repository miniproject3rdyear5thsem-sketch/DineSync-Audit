
import { generateOtpCode, hashOtpCode } from "@/lib/otp";
import { sendSms } from "@/lib/twilio";
import {
  consumeChallenge,
  countRecentChallenges,
  createOtpChallenge,
  deleteOtpChallenge,
  findLatestActiveChallenge,
  incrementChallengeAttempts,
} from "@/repositories/otp.repository";

export const GUEST_OTP_RATE_LIMITED = "GUEST_OTP_RATE_LIMITED";
export const GUEST_OTP_EXPIRED = "GUEST_OTP_EXPIRED";
export const GUEST_OTP_INVALID = "GUEST_OTP_INVALID";
export const GUEST_OTP_TOO_MANY_ATTEMPTS =
  "GUEST_OTP_TOO_MANY_ATTEMPTS";

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_WINDOW_MS = 30 * 1000;
const MAX_ATTEMPTS = 5;

export const requestGuestOtp = async (phone: string): Promise<void> => {
  const recent = await countRecentChallenges(
    phone,
    new Date(Date.now() - RESEND_WINDOW_MS),
  );

  if (recent > 0) {
    throw new Error(GUEST_OTP_RATE_LIMITED);
  }

  const code = generateOtpCode();

  const challenge = await createOtpChallenge({
    phone,
    codeHash: hashOtpCode(code),
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
  });

  try {
    if (process.env.DINESYNC_GUEST_OTP_MODE === "console") {
      if (process.env.NODE_ENV !== "development") {
        throw new Error("Console OTP mode is permitted only in development.");
      }

      console.info(
        `[DineSync DEV OTP] Guest phone ending ${phone.slice(-4)}: ${code}`,
      );
    } else {
      await sendSms(
        phone,
        `Your DineSync verification code is ${code}. It expires in 5 minutes.`,
      );
    }
  } catch (error) {
    try {
      await deleteOtpChallenge(challenge.id);
    } catch (cleanupError) {
      console.error(
        "Failed to clean up OTP challenge after delivery failure:",
        cleanupError,
      );
    }

    throw error;
  }
};

export const verifyGuestOtp = async (
  phone: string,
  code: string,
): Promise<void> => {
  const challenge = await findLatestActiveChallenge(phone, new Date());

  if (!challenge) {
    throw new Error(GUEST_OTP_EXPIRED);
  }

  if (challenge.attempts >= MAX_ATTEMPTS) {
    throw new Error(GUEST_OTP_TOO_MANY_ATTEMPTS);
  }

  if (hashOtpCode(code) !== challenge.codeHash) {
    await incrementChallengeAttempts(challenge.id);
    throw new Error(GUEST_OTP_INVALID);
  }

  await consumeChallenge(challenge.id);
};

