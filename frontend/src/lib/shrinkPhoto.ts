const MAX_PX = 1600;

// A PHOTO MADE SMALL BEFORE IT GOES UP — at most 1600px on its longest side, as a JPEG. A rack keeps one picture address,
// so its list draws the same file its page does, and a phone's camera makes 5 MB of it. Drawing it again also drops the
// photo's hidden data: the address is public, and a phone writes where it stood into the file.
//
// With `area`, only that part of the photo is kept — in the photo's own pixels, turned the way it is shown.
//
// Rejects when the file is not a picture the browser can read.
export async function shrinkPhoto(
  file: File,
  area?: { x: number; y: number; width: number; height: number },
): Promise<File> {
  const picture = await createImageBitmap(file);
  // Held inside the picture: a rounded edge one pixel out would leave a white line.
  const x = Math.max(0, area?.x ?? 0);
  const y = Math.max(0, area?.y ?? 0);
  const part = {
    x,
    y,
    width: Math.min(area?.width ?? picture.width, picture.width - x),
    height: Math.min(area?.height ?? picture.height, picture.height - y),
  };
  const scale = Math.min(1, MAX_PX / Math.max(part.width, part.height));

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(part.width * scale));
  canvas.height = Math.max(1, Math.round(part.height * scale));

  const pen = canvas.getContext("2d")!;
  // A JPEG has no see-through: without this a transparent PNG turns black.
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, part.x, part.y, part.width, part.height, 0, 0, canvas.width, canvas.height);
  picture.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("the photo could not be drawn");

  return new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg" });
}
