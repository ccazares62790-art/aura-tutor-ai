/**
 * Auto-Detector Universal de Hardware y Capacidades del Navegador ($0)
 *
 * Detecta en milisegundos las capacidades reales de la laptop, PC o móvil:
 * - GPU real (NVIDIA, AMD, Intel, Apple Silicon) vía WebGL2 + WebGPU
 * - Núcleos de CPU y RAM aproximada
 * - Disponibilidad de paquete 3D Gaussian Splatting (assets/tutor/tutor_3dgs.zip)
 * - Recomendación automática de modo visual estable para 30-60 FPS constantes
 */

export async function detectHardwareProfile() {
  const profile = {
    gpuName: 'GPU estándar del navegador',
    gpuVendor: 'unknown',
    hasWebGL2: false,
    hasWebGPU: false,
    cores: navigator.hardwareConcurrency || 4,
    ramGB: navigator.deviceMemory || null,
    isMobile: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent),
    tier: 'balanced', // 'ultra' | 'balanced' | 'light'
    hasLamAsset: false,
    recommendedRenderer: 'living-25d',
  };

  // 1. Detectar WebGL2 y nombre exacto de la tarjeta gráfica
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (gl) {
      profile.hasWebGL2 = Boolean(testCanvas.getContext('webgl2'));
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        profile.gpuName = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || profile.gpuName;
        profile.gpuVendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || profile.gpuVendor;
      }
    }
  } catch (err) {
    console.warn('[HardwareDetector] Error consultando WebGL:', err);
  }

  // 2. Detectar WebGPU real (ideal para 3D Gaussian Splatting y WebLLM local)
  if ('gpu' in navigator) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        profile.hasWebGPU = true;
      }
    } catch (_) {}
  }

  // 3. Clasificar nivel de rendimiento
  const gpuLower = profile.gpuName.toLowerCase();
  const isDedicatedGPU =
    /(rtx|gtx|radeon rx|arc a|apple m[1-9]|geforce|quadro|titan)/i.test(gpuLower);
  const isSoftwareRenderer = /(swiftshader|llvmpipe|microsoft basic render)/i.test(gpuLower);

  if (isSoftwareRenderer || (profile.isMobile && profile.cores <= 4)) {
    profile.tier = 'light';
  } else if (isDedicatedGPU && profile.hasWebGPU) {
    profile.tier = 'ultra';
  } else if (profile.hasWebGL2) {
    profile.tier = 'balanced';
  } else {
    profile.tier = 'light';
  }

  // 4. Comprobar si ya existe el paquete 3D Gaussian Splatting (LAM) en assets/tutor/
  try {
    const res = await fetch('./assets/tutor/tutor_3dgs.zip', { method: 'HEAD' });
    profile.hasLamAsset = res.ok;
  } catch (_) {
    profile.hasLamAsset = false;
  }

  // 5. Seleccionar el motor visual óptimo y más estable para este dispositivo
  if (profile.hasLamAsset && (profile.tier === 'ultra' || profile.tier === 'balanced')) {
    profile.recommendedRenderer = 'lam-3dgs';
  } else {
    profile.recommendedRenderer = 'living-25d';
  }

  return profile;
}
