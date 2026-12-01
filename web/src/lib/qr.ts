'use client';
// Lee el contenido de un código QR desde una foto. Todo ocurre en el teléfono: la imagen no se envía a ningún lado.

interface Detector { detect(imagen: ImageBitmap): Promise<{ rawValue: string }[]> }

export async function leerQRDeImagen(archivo: File): Promise<string | null> {
  const bitmap = await createImageBitmap(archivo);
  try {
    // 1) Lector nativo del navegador (Chrome en Android), si existe.
    const C = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    if (C) {
      try {
        const r = await new C({ formats: ['qr_code'] }).detect(bitmap);
        if (r[0]?.rawValue) return r[0].rawValue;
      } catch { /* sigue con jsQR */ }
    }
    // 2) jsQR (funciona en cualquier navegador, iPhone incluido). Se achica la foto para que sea rápido.
    const { default: jsQR } = await import('jsqr');
    for (const lado of [1600, 1000, 2400]) {
      const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
      const w = Math.round(bitmap.width * escala), h = Math.round(bitmap.height * escala);
      const lienzo = new OffscreenCanvas(w, h);
      const ctx = lienzo.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0, w, h);
      const datos = ctx.getImageData(0, 0, w, h);
      const r = jsQR(datos.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (r?.data) return r.data;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
