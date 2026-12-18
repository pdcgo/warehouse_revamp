const MAX_PX = 1600;

// A PHOTO MADE SMALL BEFORE IT GOES UP — at most 1600px on its longest side, as a JPEG. A rack keeps one picture address,
// so its list draws the same file its page does, and a phone's camera makes 5 MB of it. Drawing it again also drops the
// photo's hidden data: the address is public, and a phone writes where it stood into the file.
//
// Rejects when the file is not a picture the browser can read.
export async function shrinkPhoto(file: File): Promise<File> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, MAX_PX / Math.max(picture.width, picture.height));

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));

  const pen = canvas.getContext("2d")!;
  // A JPEG has no see-through: without this a transparent PNG turns black.
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("the photo could not be drawn");

  return new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg" });
}
