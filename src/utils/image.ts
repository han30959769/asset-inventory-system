export interface CompressedImageResult {
  base64Data: string;
  dataUrl: string;
  mimeType: string;
  fileName: string;
}

/**
 * 將手機拍照或上傳的圖片壓縮為最大邊長 maxDim px 的 JPEG，大幅節省行動網路流量與 GAS 上傳時間
 */
export function compressImageToBase64(
  file: File,
  maxDim = 1280,
  quality = 0.8
): Promise<CompressedImageResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式不支援或檔案已損毀'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('瀏覽器不支援 Canvas 圖片壓縮'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64Data = dataUrl.split(',')[1] || '';
        const baseName = file.name.replace(/\.[^/.]+$/, '') || 'asset_photo';

        resolve({
          base64Data,
          dataUrl,
          mimeType: 'image/jpeg',
          fileName: `${baseName}_${Date.now()}.jpg`,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 解析 Google Drive 各種網址格式，轉換為現代瀏覽器可穩定顯示的 thumbnail 與原始檢視連結
 */
export function resolveImageUrls(rawUrl?: string): {
  thumbnailUrl: string;
  fullUrl: string;
} {
  const url = (rawUrl || '').trim();
  if (!url) {
    return { thumbnailUrl: '', fullUrl: '' };
  }
  if (url.startsWith('data:image/')) {
    return { thumbnailUrl: url, fullUrl: url };
  }

  let fileId = '';
  const pathMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (pathMatch) {
    fileId = pathMatch[1];
  } else {
    const queryMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (queryMatch) {
      fileId = queryMatch[1];
    }
  }

  if (fileId && url.includes('drive.google.com')) {
    return {
      thumbnailUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
      fullUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`,
    };
  }

  return { thumbnailUrl: url, fullUrl: url };
}
