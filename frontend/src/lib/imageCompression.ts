export interface PreparedUploadResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
  dimensions?: { width: number; height: number };
}

const MAX_DIMENSIONS = [1400, 1100, 900, 720, 560, 480];
const JPEG_QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.45];

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to read image file. Please select a valid JPG/JPEG image.'));
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Image compression failed in browser.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Prepares a student document file for upload:
 * - Enforces accepted MIME types (JPG/JPEG only for photo, JPG/JPEG or PDF for ID proof)
 * - Automatically resizes & compresses JPG/JPEG images to <= maxBytes (default 50 KB)
 *   while preserving a strict legibility floor (min 480px longest side, min quality 0.45)
 * - Allows PDFs only when already <= maxBytes
 */
export async function prepareDocumentFileForUpload(
  file: File,
  acceptedMimeTypes: string[],
  maxBytes: number
): Promise<PreparedUploadResult> {
  const normalizedType = file.type.toLowerCase();
  const isJpeg =
    normalizedType === 'image/jpeg' ||
    normalizedType === 'image/jpg' ||
    /\.jpe?g$/i.test(file.name);
  const isPdf = normalizedType === 'application/pdf' || /\.pdf$/i.test(file.name);

  if (isJpeg && !acceptedMimeTypes.includes('image/jpeg')) {
    throw new Error('JPG/JPEG is not accepted for this document.');
  }
  if (isPdf && !acceptedMimeTypes.includes('application/pdf')) {
    throw new Error('Only JPG/JPEG images are accepted for this document.');
  }
  if (!isJpeg && !isPdf) {
    const allowsPdf = acceptedMimeTypes.includes('application/pdf');
    throw new Error(
      allowsPdf
        ? 'Unsupported format. Upload a JPG/JPEG image or a PDF within 50 KB.'
        : 'Unsupported format. Please upload a JPG or JPEG image.'
    );
  }

  const limitKb = Math.round(maxBytes / 1024);

  if (isPdf) {
    if (file.size > maxBytes) {
      throw new Error(
        `PDF is ${Math.round(file.size / 1024)} KB, which exceeds the ${limitKb} KB limit. Please upload a JPG/JPEG image (auto-compressed) or a legible PDF under ${limitKb} KB.`
      );
    }
    return {
      file,
      compressed: false,
      originalBytes: file.size,
      finalBytes: file.size,
    };
  }

  // Already within limit and JPEG
  if (file.size <= maxBytes && normalizedType === 'image/jpeg') {
    return {
      file,
      compressed: false,
      originalBytes: file.size,
      finalBytes: file.size,
    };
  }

  const img = await loadImageFromFile(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }

  for (const maxDim of MAX_DIMENSIONS) {
    const longest = Math.max(srcWidth, srcHeight);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of JPEG_QUALITIES) {
      const blob = await canvasToJpegBlob(canvas, quality);
      if (blob.size <= maxBytes) {
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'document';
        const compressedFile = new File([blob], `${baseName}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });
        return {
          file: compressedFile,
          compressed: true,
          originalBytes: file.size,
          finalBytes: compressedFile.size,
          dimensions: { width, height },
        };
      }
    }
  }

  throw new Error(
    `Could not compress this image under ${limitKb} KB without making text/details unreadable. Please crop closer to the document and try again.`
  );
}
