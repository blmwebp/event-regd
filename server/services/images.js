import sharp from "sharp";
import { requireThat } from "./common.js";

const MAX_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_DIMENSION = 3000; // pixels
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/jpg"];

export async function validateImage(buffer, fieldName) {
  requireThat(
    Buffer.isBuffer(buffer),
    `${fieldName} must be a valid image file.`,
  );
  requireThat(
    buffer.length <= MAX_SIZE,
    `${fieldName} exceeds 5MB limit.`,
  );

  let metadata;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    requireThat(false, `${fieldName} is not a valid image file.`);
  }

  requireThat(
    ALLOWED_TYPES.includes(metadata.format === "jpeg" ? "image/jpeg" : `image/${metadata.format}`),
    `${fieldName} must be PNG or JPEG.`,
  );

  requireThat(
    metadata.width <= MAX_DIMENSION && metadata.height <= MAX_DIMENSION,
    `${fieldName} dimensions exceed ${MAX_DIMENSION}px limit.`,
  );

  return { width: metadata.width, height: metadata.height, format: metadata.format };
}
