// A PRODUCT'S PICTURE IS SQUARE — reading a picked file's size, and cutting a square out of it before it is uploaded.

/** A picked picture the browser has opened: its file, and its size as it is SEEN (a phone photo's rotation applied). */
export interface Photo {
  file: File;
  img: HTMLImageElement;
  width: number;
  height: number;
  /** Where its frame starts — where it was cut before; the middle when it never was. */
  start?: Square;
}

/** A square of a photo, in the photo's own pixels. */
export interface Square {
  x: number;
  y: number;
  size: number;
}

/** A square cut out of a photo: the new file, and where in the photo it was. */
export interface Cut {
  file: File;
  square: Square;
}

export type Corner = "nw" | "ne" | "sw" | "se";

// A few pixels off square is not worth a question: 1200 × 1195 goes in as it is.
const TOLERANCE = 0.01;
// The largest square saved. Past it a phone photo only makes a heavier upload, and iOS draws an over-large canvas blank.
const MAX_SIDE = 2048;
// The smallest square that can be framed, as a part of the photo's shorter side.
const SMALLEST = 0.2;
const QUALITY = 0.92;

/** The file opened as a picture, or null when this browser cannot (an iPhone's HEIC in Chrome, a broken file). */
export function openPhoto(file: File): Promise<Photo | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: width, naturalHeight: height } = img;
      if (width > 0 && height > 0) {
        resolve({ file, img, width, height });
      } else {
        closePhoto(img);
        resolve(null);
      }
    };
    img.onerror = () => {
      closePhoto(img);
      resolve(null);
    };
    img.src = URL.createObjectURL(file);
  });
}

export function closePhoto(img: HTMLImageElement) {
  URL.revokeObjectURL(img.src);
}

export function isSquare({ width, height }: Photo): boolean {
  return Math.abs(width - height) <= TOLERANCE * Math.max(width, height);
}

export function sameSquare(a: Square, b: Square): boolean {
  return a.x === b.x && a.y === b.y && a.size === b.size;
}

/** The largest square the photo holds, in its middle. */
export function middleSquare({ width, height }: Photo): Square {
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/** The frame moved by dx, dy — it never leaves the photo. */
export function moveSquare(photo: Photo, from: Square, dx: number, dy: number): Square {
  return {
    x: clamp(from.x + dx, 0, photo.width - from.size),
    y: clamp(from.y + dy, 0, photo.height - from.size),
    size: from.size,
  };
}

/** One corner pulled by dx, dy — the opposite corner stays where it is, and the frame stays square and on the photo. */
export function resizeSquare(photo: Photo, from: Square, corner: Corner, dx: number, dy: number): Square {
  const west = corner.endsWith("w");
  const north = corner.startsWith("n");
  const fixedX = west ? from.x + from.size : from.x;
  const fixedY = north ? from.y + from.size : from.y;

  const wanted = from.size + Math.max(west ? -dx : dx, north ? -dy : dy);
  const room = Math.min(west ? fixedX : photo.width - fixedX, north ? fixedY : photo.height - fixedY);
  const size = clamp(wanted, SMALLEST * Math.min(photo.width, photo.height), room);

  return { x: west ? fixedX - size : fixedX, y: north ? fixedY - size : fixedY, size };
}

// What the cut is saved as: a PNG and a WebP stay what they are, a picture that may be see-through becomes a PNG, and any
// other a JPEG. A browser that cannot write the type gives a PNG instead, so the name follows what came out.
function savedAs(type: string): string {
  if (type === "image/png" || type === "image/webp") return type;
  return type === "image/gif" || type === "image/svg+xml" ? "image/png" : "image/jpeg";
}

/** The square cut out of the photo's own pixels, as a file with the photo's name — null when the browser gave nothing. */
export async function cutSquare(photo: Photo, square: Square): Promise<File | null> {
  const side = Math.max(1, Math.round(Math.min(square.size, MAX_SIDE)));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const pen = canvas.getContext("2d");
  if (!pen) return null;

  pen.imageSmoothingQuality = "high";
  pen.drawImage(photo.img, square.x, square.y, square.size, square.size, 0, 0, side, side);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, savedAs(photo.file.type), QUALITY));
  if (!blob) return null;

  const base = photo.file.name.replace(/\.[^.]*$/, "") || "image";
  const ext = blob.type === "image/jpeg" ? "jpg" : blob.type.slice("image/".length);
  return new File([blob], `${base}.${ext}`, { type: blob.type });
}
