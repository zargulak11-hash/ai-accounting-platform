/**
 * Browser-side generator for temporary seller passwords (Phase F, approved).
 *
 * - Randomness: `crypto.getRandomValues` only (never Math.random), with rejection sampling so every
 *   character of the alphabet is equally likely (no modulo bias).
 * - Format: three groups of 4 characters, e.g. "Kp7w-x3Fq-9mRt" — easy to read aloud and type;
 *   12 random characters from a 56-character alphabet ≈ 69.7 bits of entropy.
 * - Alphabet avoids look-alike characters (0/O, 1/l/I) because the owner hands it over in person.
 * - Every result is checked against the backend password policy (passwordProblem), including the
 *   "not the seller's phone number" rule; the result is never stored or logged by this module.
 */
import { passwordProblem } from "@/lib/validation/password";

export const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const GROUPS = 3;
const GROUP_LENGTH = 4;

type RandomSource = (buffer: Uint8Array) => Uint8Array;

const browserRandom: RandomSource = (buffer) => crypto.getRandomValues(buffer);

/** Uniformly random index in [0, size) using rejection sampling on bytes. */
function randomIndex(size: number, random: RandomSource): number {
  const limit = 256 - (256 % size); // largest multiple of `size` below 256
  const byte = new Uint8Array(1);
  for (;;) {
    random(byte);
    const value = byte[0] ?? 0;
    if (value < limit) return value % size;
  }
}

function candidate(random: RandomSource): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g++) {
    let group = "";
    for (let i = 0; i < GROUP_LENGTH; i++) group += PASSWORD_ALPHABET.charAt(randomIndex(PASSWORD_ALPHABET.length, random));
    groups.push(group);
  }
  return groups.join("-");
}

const hasLetterAndDigit = (value: string) => /[A-Za-z]/.test(value) && /[0-9]/.test(value);

/**
 * A strong temporary password that the backend policy accepts for this seller's phone.
 * `random` is injectable for tests only.
 */
export function generateTemporaryPassword(phone?: string | null, random: RandomSource = browserRandom): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    const value = candidate(random);
    if (passwordProblem(value, phone) === null && hasLetterAndDigit(value)) return value;
  }
  // Practically unreachable (needs 100 consecutive rejections); fail loudly instead of weakening.
  throw new Error("Could not generate a temporary password.");
}
