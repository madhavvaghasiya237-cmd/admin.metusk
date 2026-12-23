export const productImageLimit = 25 * 1024 * 1024;
export const productImageAccept = ".png,.apng,.jpg,.jpeg,.jpe,.jfif,.webp,.bmp,.svg,.tif,.tiff,image/png,image/jpeg,image/webp,image/bmp,image/svg+xml,image/tiff";

export function isProductImageMime(mime: string) {
  return ["image/png", "image/jpeg", "image/webp", "image/bmp", "image/svg+xml", "image/tiff"].includes(mime);
}

export function productImageType(bytes: Uint8Array, name: string, declaredMime = "") {
  const text = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  const avif = text(4, 8) === "ftyp" && Array.from({ length: Math.floor((bytes.length - 8) / 4) }, (_, index) => text(8 + index * 4, 12 + index * 4)).some(brand => brand === "avif" || brand === "avis");
  if (/\.avifs?$/i.test(name) || declaredMime.toLowerCase() === "image/avif" || avif) throw new Error("AVIF images are not allowed. Choose another image format.");
  if (/\.(gif|ico|cur)$/i.test(name) || ["image/gif", "image/x-icon", "image/vnd.microsoft.icon"].includes(declaredMime.toLowerCase()) || ["GIF87a", "GIF89a"].includes(text(0, 6)) || (bytes[0] === 0 && bytes[1] === 0 && [1,2].includes(bytes[2]) && bytes[3] === 0)) throw new Error("GIF and icon images are not allowed. Choose PNG, JPG, WebP, BMP, SVG or TIFF.");
  if (/\.(png|apng)$/i.test(name) && [137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value)) return "image/png";
  if (/\.(jpe?g|jpe|jfif)$/i.test(name) && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (/\.webp$/i.test(name) && text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (/\.bmp$/i.test(name) && text(0, 2) === "BM") return "image/bmp";
  if (/\.tiff?$/i.test(name) && ["II*\0", "MM\0*", "II+\0", "MM\0+"].includes(text(0, 4))) return "image/tiff";
  if (/\.svg$/i.test(name) && /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>)/i.test(new TextDecoder().decode(bytes))) return "image/svg+xml";
  return null;
}

export function convertedImageName(name: string) {
  return `${name.slice(0, 146)}.png`;
}
