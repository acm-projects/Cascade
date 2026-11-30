// Timeline frames are WebP: smaller than JPEG at the same look, so they're quicker to make and show.
// Safari can't write WebP from a canvas (it would quietly hand back a big PNG), so it keeps JPEG.
let type;

export function frameType() {
  if (!type) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    type = canvas.toDataURL("image/webp").startsWith("data:image/webp") ? "image/webp" : "image/jpeg";
  }
  return type;
}
