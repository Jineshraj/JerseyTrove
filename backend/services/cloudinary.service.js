/**
 * Uploads a Buffer (e.g. image from Telegram) to Cloudinary using unsigned upload preset
 * @param {Buffer} buffer 
 * @param {string} filename 
 * @returns {Promise<string>} Secure URL of uploaded image
 */
export const uploadBufferToCloudinary = async (buffer, filename = "jersey.jpg") => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error(
      "Cloudinary credentials (CLOUDINARY_CLOUD_NAME and CLOUDINARY_UPLOAD_PRESET) are not configured."
    );
  }

  const base64Image = `data:image/jpeg;base64,${buffer.toString("base64")}`;

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        file: base64Image,
        upload_preset: uploadPreset,
      }),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Cloudinary upload failed (${response.status}): ${errorText}`);
  }

  const result = await response.json();
  return result.secure_url;
};
