// Leave space for multipart headers and form fields in the hosted request.
export async function prepareDriverUploads(body) {
  const images = [...body.entries()].filter(([, value]) => value instanceof File);
  if (images.reduce((total, [, file]) => total + file.size, 0) <= 4_000_000) return;
  for (const [field, file] of images) {
    if (file.size < 1_000_000) continue;
    if (!["image/jpeg", "image/webp", "image/png"].includes(file.type)) {
      throw new Error("Choose JPEG, PNG, or WebP photos.");
    }
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, (field === "photo" ? 640 : 1600) / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.78));
    if (!blob) throw new Error("Could not prepare this photo. Choose a smaller image.");
    body.set(field, blob, field + ".jpg");
  }
  const size = [...body.values()].reduce((total, value) => total + (value.size || 0), 0);
  if (size > 4_000_000) throw new Error("Choose smaller photos and try again.");
}
