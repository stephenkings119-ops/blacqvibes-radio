import { createHmac } from "node:crypto";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanText(value) {
  return Array.from(value.normalize("NFC"))
    .filter((character) => {
      const code = character.codePointAt(0);
      return !(code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127);
    })
    .join("")
    .trim();
}

export function validateContactSubmission(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Submit a valid contact message." };
  }

  const name = typeof body.name === "string" ? cleanText(body.name) : "";
  const email = typeof body.email === "string" ? cleanText(body.email).toLowerCase() : "";
  const enquiryType = typeof body.enquiryType === "string" ? cleanText(body.enquiryType) : "";
  const message = typeof body.message === "string" ? cleanText(body.message) : "";

  if (!name || name.length > 160) return { error: "Name must be between 1 and 160 characters." };
  if (email.length < 3 || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!enquiryType || enquiryType.length > 80) {
    return { error: "Enquiry type must be between 1 and 80 characters." };
  }
  if (!message || message.length > 20_000) {
    return { error: "Message must be between 1 and 20,000 characters." };
  }

  return { value: { sender_name: name, sender_email: email, enquiry_type: enquiryType, message } };
}

export function keyedContactHash(secret, value) {
  return createHmac("sha256", secret).update(value).digest();
}
