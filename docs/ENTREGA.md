# Entrega de Jarvis a Importadora Bella

**Fecha:** 14 de diciembre de 2026
**De:** Reditus Consulting
**Para:** Fabrizio Aguilar Muñoz y Emilia (Importadora Bella)
**Producción:** https://jarvisecom.com · **Código:** este repositorio, rama `main`

Este documento es el punto de partida para quien siga con Jarvis. Dice qué se
entrega, en qué estado está, qué cuentas hay que pasar a nombre de Importadora
Bella y cómo seguir trabajando con Claude sin romper nada. El detalle técnico
completo está en `docs/FUENTES_DE_CONOCIMIENTO_Y_HANDOVER.md`.

---

## 1. Estado al momento de la entrega

| Qué | Estado |
|---|---|
| Aplicación en producción | Funcionando en jarvisecom.com. Railway la publica sola con cada cambio que entra a `main`. |
| Pruebas automáticas | 224 de 224 pasan (`npm test`). |
| Compilación | Sin errores (`npm run build`). |
| Ventas de Shopify | Se sincronizan cada pocos minutos. |
| Meta y TikTok | Llegan por **Windsor.ai** cada pocos minutos. |
| Salud de la sincronización | `https://jarvisecom.com/api/health`: cada fuente con su última corrida y si tuvo error. |

### Lo último que se hizo

- **14-dic.**
  - En *Estadísticas CEO → Campañas del año* ahora aparecen dos indicadores:
    - **CPA de plataforma**: gasto ÷ compras que reportan Meta y TikTok.
    - **CPA real**: gasto ÷ pedidos que entraron a Shopify.
  - También se agregó la columna de pedidos de la tienda en las tablas. El CPA real de noviembre da $5,78, igual que el Cuadre del Panel.
  - Con un filtro de plataforma o de centro de negocios, el CPA real aparece como «—», porque Shopify no sabe de qué plataforma vino cada pedido.
- **14-dic.** Una cuenta chica que gastaba a saltos y dejó de gastar ya no se marca como «caída de la conexión». Era el caso de CP1 Top Ventas.
- **7-dic.**
  - Productos nuevos enlazados y búsqueda por alias.
  - Noviembre cuadrado entre Shopify y las plataformas.
  - Una cuenta que dejó de gastar ya no se marca como caída. Era el caso de CP5 Bellav Corp.

---

## 2. Cuentas y servicios: qué hay que pasar a su nombre

**Ninguna clave va en este documento ni en el repositorio.** Las claves viven en
las variables de Railway y en el panel de cada servicio. La lista de variables,
con lo que hace cada una, está en `.env.example`.

| # | Servicio | Para qué | Dónde está hoy | Qué hacer en la entrega |
|---|---|---|---|---|
| 1 | **GitHub** | El código | Cuenta `reditusconsultingholding-blip`, repositorio `ImportadoraBellaApp` | Agregar la cuenta de Emilia (`dulcevb01-a11y`) como colaboradora con permiso de escritura, o transferir el repositorio a una cuenta de Importadora Bella. **El repositorio hoy es público: conviene hacerlo privado.** |
| 2 | **Railway** | Servidor de la app, variables y registros | Cuenta de Reditus, proyecto `charismatic-wisdom`, servicio `ImportadoraBellaApp` (plan Hobby) | Transferir el proyecto a un workspace de Importadora Bella, con su propio medio de pago. Si no, crear un proyecto nuevo conectado al repositorio y copiar las variables. Railway publica cada cambio que entra a `main`. |
| 3 | **Supabase** | Base de datos (Postgres) | Proyecto `pqlchgdwvjuyuknyexpe` (us-east-1), plan Free | Invitar a la persona de Importadora Bella como *Owner* de la organización. **Recomendado:** pasar a Pro (USD 25 al mes) para tener copias de seguridad diarias; el plan Free no tiene. |
| 4 | **Name.com** | Dominios `jarvisecom.com` y `jarvisecom.world` | Cuenta de Reditus. `jarvisecom.com` vence el 3-sep-2027 | Transferir los dominios a una cuenta de ellos, o al menos activar la renovación automática. Si el dominio vence, la app deja de responder. |
| 5 | **Windsor.ai** | Trae Meta Ads y TikTok Ads | Cuenta de la empresa | Revisar que el plan esté a nombre de Importadora Bella. Si se cambia la clave de la API, actualizar `WINDSOR_API_KEY` en Railway. |
| 6 | **Shopify** | Ventas de la tienda | App «Jarvin Panal» en el Dev Dashboard de la tienda | Ya es de la tienda. Nada que mover. |
| 7 | **Anthropic** | La IA del chat de Jarvis y de los análisis | Variable `ANTHROPIC_API_KEY` en Railway | Revisar a nombre de quién está la cuenta. Si no es de ellos, crear una propia en console.anthropic.com y reemplazar la variable. |
| 8 | **Resend** | Correos de reportes y alertas | Variables `RESEND_API_KEY` y `EMAIL_FROM_DOMAIN` | Igual que la anterior. Además, faltan los registros DNS de Resend en Name.com: sin ellos, los correos solo llegan al dueño de la cuenta de Resend. |
| 9 | **Notion** | Tareas y la base *PRODUCTOS ORDEN* | Workspace de Importadora Bella | Ya es de ellos. Se conecta desde *Conexiones*. |

**Tres claves que no se deben cambiar a la ligera.** Las tres están en Railway.

| Clave | Si se cambia |
|---|---|
| `SESSION_SECRET` | Se cierran todas las sesiones abiertas. |
| `ENCRYPTION_KEY` | Cifra los tokens guardados en la base. Si se cambia, esos tokens quedan ilegibles y hay que reconectar Notion, Shopify y Dropi. |
| `CRON_SECRET` | Protege las tareas programadas. Si se cambia, hay que cambiarla en todos los servicios que la usan. |

---

## 3. Pendientes conocidos

1. **Conexión directa con Meta.** El código está listo (`src/lib/meta-directo.ts`), pero nunca se activó porque falta el token de Meta. Se pidió el 16 y el 19 de noviembre. Mientras tanto, Meta llega por Windsor, que funciona. Para activarla, cargar un token de usuario del sistema del Business Manager desde *Conexiones*.
2. **CP2 - Top Ventas** no entrega datos desde el 10 de noviembre. Si se apagó a propósito, márquenla como apagada en *Conexiones* y el aviso desaparece.
3. **No hay base de pruebas.** `npm run dev` usa la base de producción (ver la sección 4).
4. **Copias de seguridad.** Supabase Free no las hace. Ver el punto 3 de la tabla anterior.

---

## 4. Cómo seguir trabajando (con Claude o sin él)

### 4.1 Preparar la computadora una vez

```bash
git clone https://github.com/reditusconsultingholding-blip/ImportadoraBellaApp.git
cd ImportadoraBellaApp
npm install
cp .env.example .env    # completar DATABASE_URL y SESSION_SECRET como mínimo
npm run dev             # http://localhost:3000
```

### 4.2 Antes de cada cambio que se publica

```bash
npm test          # las 224 pruebas
npm run build     # compila y revisa tipos
git push origin main   # Railway publica en 2 a 4 minutos
```

Después, abrir `https://jarvisecom.com/api/health` y confirmar que el campo
`build` muestra el código del cambio nuevo.

### 4.3 Reglas que evitan los errores más caros

- **La base de desarrollo es la de producción.**
  - No correr scripts que borren o reescriban datos sin una copia antes.
  - El reloj de sincronización está apagado en desarrollo. No encenderlo (`RELOJ_EN_DESARROLLO=1`) contra producción.
- **Cambios de esquema.** No usar `prisma migrate`. El procedimiento es:
  1. Generar el SQL con `prisma migrate diff`.
  2. Leerlo antes de aplicarlo.
  3. Guardarlo en `prisma/manual-sql/AAAA-MM-DD-tema.sql`.
  4. Aplicarlo en Supabase antes de publicar el código que lo usa.

  El paso a paso está en `FUENTES_DE_CONOCIMIENTO_Y_HANDOVER.md` §3.3.
- **Antes de «arreglar» algo que parece raro, leer `docs/DECISIONES.md` y los comentarios del código.** Casi todo lo raro tiene una razón escrita: un caso real que se rompió.
- **Una fórmula del control o del CPA que cambia a propósito** necesita su prueba actualizada en `tests/` y una línea en `docs/DECISIONES.md`.
- **Ninguna clave en el código.** Van en `.env` (que no se sube) y en Railway.

### 4.4 Con Claude

`CLAUDE.md`, en la raíz, le dice a Claude cómo está armado el proyecto y qué
revisar antes de tocar algo. Basta con abrir la carpeta del repositorio en
Claude Code y pedirle el cambio con un ejemplo concreto («en Estadísticas CEO,
quiero ver X al lado de Y»). Pedirle siempre que corra `npm test` y
`npm run build` antes de subir.

---

## 5. Mapa rápido del código

| Carpeta | Qué hay |
|---|---|
| `src/app/dashboard/` | Cada pantalla, una carpeta por sección. Por ejemplo, `ceo/` es *Estadísticas CEO* y `control/` es *Control publicitario*. |
| `src/app/api/` | Las rutas que usan las pantallas. Cada una revisa la sesión y los permisos. |
| `src/lib/` | La lógica: cálculos, sincronizaciones y avisos. Por ejemplo, `ceo-campanas.ts` es lo de *Campañas del año*, `pedidos-reales.ts` cuenta los pedidos de Shopify y `salud-cuentas.ts` decide si una cuenta se cayó. |
| `prisma/schema.prisma` | El modelo de la base. |
| `prisma/manual-sql/` | Cada cambio de esquema aplicado en producción, con fecha. |
| `tests/` | Las pruebas de regresión. |
| `docs/` | Manual de uso, decisiones, requerimiento y documento técnico. |
