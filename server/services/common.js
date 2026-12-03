import {
  createHash,
  randomBytes,
  scrypt as derive,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { parsePhoneNumberFromString, getCountries } from "libphonenumber-js";
const scrypt = promisify(derive);
export function requireThat(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
export function string(value, max = 150) {
  requireThat(
    typeof value === "string" && value.trim() && value.trim().length <= max,
    "Please check the required fields and their lengths.",
  );
  return value.trim();
}
export function emailOf(value) {
  const email = string(value, 254).toLowerCase();
  requireThat(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    "Enter a valid email address.",
  );
  return email;
}
export const token = () => randomBytes(32).toString("hex");
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export async function passwordHash(
  password,
  salt = randomBytes(16).toString("hex"),
) {
  return salt + ":" + (await scrypt(password, salt, 64)).toString("hex");
}
export async function passwordMatches(password, stored) {
  return timingSafeEqual(
    Buffer.from(await passwordHash(password, stored.split(":")[0])),
    Buffer.from(stored),
  );
}
export function attendee(input, config, { editing = false } = {}) {
  const details = {};
  for (const key of [
    "first",
    "last",
    "company",
    "job",
    "title",
    "function",
    "country",
  ]) {
    const value = input[key] ?? "";
    details[key] =
      value === "" && config.optional.includes(key) ? "" : string(value);
    if (!editing && details[key] && config.choices[key])
      requireThat(
        config.choices[key].includes(details[key]),
        "Select a listed " + key + ".",
      );
  }
  requireThat(
    !details.country || getCountries().includes(details.country),
    "Select a country.",
  );
  const phone = parsePhoneNumberFromString(string(input.phone, 35));
  requireThat(phone?.isValid(), "Enter a valid international mobile number.");
  return { details, email: emailOf(input.email), phone: phone.number };
}
export function validConfig(c) {
  requireThat(c && typeof c === "object", "Missing event configuration.");
  if (c.labels) {
    for (const label of Object.values(c.labels)) string(label, 80);
  }

  for (const key of ["name", "venue", "dates", "zone", "terms"])
    string(c[key], key === "terms" ? 12000 : 200);
  try {
    new Intl.DateTimeFormat("en", { timeZone: c.zone });
  } catch {
    requireThat(false, "Invalid time zone.");
  }
  requireThat(
    ["draft", "open", "closed"].includes(c.status),
    "Invalid registration status.",
  );
  requireThat(
    Array.isArray(c.optional) &&
      c.optional.every((k) => ["title", "function", "country"].includes(k)),
    "Invalid optional fields.",
  );
  for (const k of ["title", "job", "function"]) {
    const list = c.choices?.[k];
    requireThat(
      Array.isArray(list) && list.length && list.length <= 300,
      "Enter dropdown options.",
    );
    list.forEach((x) => string(x));
  }
  for (const key of ["w", "h"])
    requireThat(
      Number.isFinite(c.badge?.[key]) && c.badge[key] >= 2 && c.badge[key] <= 8,
      "Badge dimensions must be 2–8 inches.",
    );
  for (const k of ["x", "y", "qrX", "qrY"])
    requireThat(
      Number.isFinite(c.layout?.[k]) &&
        c.layout[k] >= 0 &&
        c.layout[k] <= (k.endsWith("X") || k === "x" ? 82 : 76),
      "Position is outside the page.",
    );
  requireThat(
    Array.isArray(c.maps) && c.maps.length <= 8,
    "At most eight floor plans.",
  );
  // Validate header and footer are UUIDs if present
  if (c.header) {
    requireThat(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.header),
      "Invalid header image ID.",
    );
  }
  if (c.footer) {
    requireThat(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.footer),
      "Invalid footer image ID.",
    );
  }
  return c;
}
