# Expansión Opcional: Animación Neural (LivePortrait) y Busto 3D en Blender ($0)

Esta carpeta documenta cómo llevar los mismos activos hiperrealistas de `../assets/tutor/` al siguiente nivel en una PC con tarjeta gráfica dedicada (NVIDIA RTX / Apple Silicon), manteniendo un costo de **$0**.

## Opción A — Animación Fotográfica Total en Tiempo Real (LivePortrait + MuseTalk)
Ambos son proyectos open-source gratuitos que pueden tomar directamente `../assets/tutor/tutor_master.jpg` como retrato fuente:
1. **LivePortrait:** Anima cabeza, ojos, microsacadas, cejas y gestos faciales completos en video real conservando la piel exacta de la foto.
2. **MuseTalk / EchoMimic:** Sincroniza labios y mandíbula con el audio TTS en tiempo real.
3. Puedes exponer un pequeño servidor WebRTC/WebSocket local y conectar el stream `<video>` dentro de `js/livingAvatar.js`.

## Opción B — Busto 3D Hiperrealista en Blender para WebGL/Three.js
1. Genera en Nano Banana dos vistas adicionales (perfil izquierdo y perfil derecho con la misma luz) a partir de `tutor_master.jpg`.
2. Reconstruye la malla 3D en **Blender** (gratuito) con **DECA / EMOCA** o **MPFB2**, proyectando la textura de piel y creando los 52 *blendshapes* estándar ARKit.
3. Exporta en formato `.glb` comprimido y cárgalo en el navegador con **Three.js** (`MeshPhysicalMaterial` + *Subsurface Scattering* + mapa HDRI de estudio).
