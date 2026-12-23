import sharp from "sharp";
import { CommerceError } from "./commerce.ts";
import { convertedImageName, productImageLimit, productImageType } from "./product-image-format.ts";

export async function convertProductImage(bytes: Uint8Array, name: string, declaredMime: string) {
  if (!bytes.length || bytes.length > productImageLimit) throw new CommerceError("Choose an image no larger than 25 MB.", 413);
  let mime: string | null;
  try { mime = productImageType(bytes.subarray(0, 65536), name, declaredMime); }
  catch (error) { throw new CommerceError((error as Error).message, 415); }
  if (!["image/tiff", "image/svg+xml"].includes(mime ?? "")) throw new CommerceError("Choose an SVG or TIFF image to convert.", 415);
  if (mime === "image/svg+xml") {
    const source = new TextDecoder().decode(bytes);
    const references = [...source.matchAll(/\b(?:href|src)\s*=\s*["']([^"']*)["']|url\(\s*([^)]*)\)/gi)].map(match => (match[1] ?? match[2]).trim().replace(/^["']|["']$/g, ""));
    if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|@import/i.test(source) || references.some(reference => !reference.startsWith("#") && !/^data:image\/(png|jpeg|gif|webp);base64,/i.test(reference))) throw new CommerceError("Use an SVG with embedded images and no external references.", 415);
  }
  try {
    // Rasterize SVG and the first TIFF page so every browser can show the preview.
    const output = await sharp(bytes, { limitInputPixels: 40000000 }).autoOrient().resize({ width: 4096, height: 4096, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    if (output.length > productImageLimit) throw new Error("Converted image is too large.");
    return { bytes: new Uint8Array(output), name: convertedImageName(name), mime: "image/png" };
  } catch { throw new CommerceError("This image could not be opened. Choose a valid image up to 40 megapixels.", 415); }
}
