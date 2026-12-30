# WB_Send Admin — Panel administrador en línea

Dashboard web (HTML/CSS/JS, sin build ni dependencias) para administrar WB_Send
desde cualquier navegador o equipo, sin depender de una línea de WhatsApp conectada
ni de un computador en particular. Usa la misma función de Supabase (`control`) que
ya usa la extensión.

## Publicar con GitHub Pages
1. Settings → Pages → Source: `Deploy from a branch` → `main` / `/ (root)`.
2. Guarda. La URL quedará algo como `https://wbsend.github.io/WB_Send_Admin/`.

## Seguridad
- La clave de desarrollador (DEV_CLAVE) **no está en ningún archivo de este repo**.
  Se escribe una sola vez en el navegador al entrar, y queda guardada solo ahí
  (sessionStorage, o localStorage si se marca "Recordar").
- El control de acceso real lo hace el servicio en Supabase (valida la clave en
  cada acción); el repositorio puede ser público sin exponer nada sensible.

## Estado (v1)
- Empresas: ver cupo/plan/vencimiento, suspender.
- Licencias: ver estado y última conexión, suspender/reactivar/revocar, bloquear línea.
- Errores reportados: ver y limpiar.
- Instaladores: ver, descargar, borrar.

Pendiente de requisito previo: la función `control` en Supabase necesita encabezados
CORS para que este Dashboard (que llama desde el navegador, no desde una extensión)
pueda recibir sus respuestas — ver nota en la conversación con Claude sobre el deploy
pendiente de aprobar.
