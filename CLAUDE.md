@AGENTS.md

# Jarvis · Importadora Bella

Panel operativo de Importadora Bella (Ecuador, contra entrega): ventas de
Shopify, pauta de Meta y TikTok (por Windsor.ai), control publicitario,
contenido, nómina y un asistente de IA. Next.js 16 + Prisma + Postgres
(Supabase). Corre en Railway; producción es https://jarvisecom.com.

Antes de cambiar algo, lee `docs/ENTREGA.md` (estado, cuentas, reglas) y, si
tocas una fórmula o algo que parece raro, `docs/DECISIONES.md` y los
comentarios del archivo: casi todo lo raro está así por un caso real.

## Reglas

- **Un push a `main` publica en producción** (Railway, 2 a 4 minutos). Antes de
  subir: `npm test` (224 pruebas) y `npm run build`. Después, confirma que
  `https://jarvisecom.com/api/health` muestra el `build` nuevo.
- **La base de desarrollo es la de producción.** No borres ni reescribas
  datos sin un respaldo previo (un JSON en `scratchpad/`, que no se sube). No
  enciendas el reloj de sincronización en local (`RELOJ_EN_DESARROLLO`).
- **Esquema:** nada de `prisma migrate`. SQL idempotente en
  `prisma/manual-sql/AAAA-MM-DD-tema.sql`, aplicado en Supabase antes de
  publicar el código que lo usa (ver `docs/FUENTES_DE_CONOCIMIENTO_Y_HANDOVER.md` §3.3).
- **Ninguna clave en el código ni en los documentos.** Van en `.env` y en
  Railway; la lista está en `.env.example`. Un campo nuevo que guarde un
  secreto se suma a `SECRETOS` en `src/lib/db.ts`.
- **Rutas de API nuevas:** `getSession`, permiso (`src/lib/permissions.ts`),
  cuerpo validado con Zod (`leerCuerpo`).
- **Cálculos pesados:** envolverlos con `memorizar` (`src/lib/memoria.ts`).
- **Si cambias un número a propósito**, actualiza su prueba en `tests/` y
  anótalo en `docs/DECISIONES.md`.
- Fechas: el negocio vive en hora de Ecuador (UTC-5). Los días se guardan como
  medianoche UTC del día de Ecuador; los pedidos de Shopify, como instante.

## Dónde está cada cosa

- Pantallas: `src/app/dashboard/<sección>/` (`ceo` = Estadísticas CEO,
  `control` = Control publicitario, `productos`, `conexiones`…).
- Lógica: `src/lib/` (`ceo-campanas.ts`, `control-publicitario.ts`,
  `shopify-vs-ads.ts`, `pedidos-reales.ts`, `salud-cuentas.ts`…).
- Pedidos reales de Shopify por producto y día: `pedidosRealesPorDia` en
  `src/lib/pedidos-reales.ts`. Es la fuente de todo «CPA real».
- Scripts de una vez: `npx tsx --env-file=.env scratchpad/x.ts`.
