import { db } from "@/lib/db";
import { fetchWindsorRows, type WindsorConnector, type WindsorRow } from "./windsor";
import type { Platform } from "@/generated/prisma/client";
import { codigosDeSku, normalizar, parseCampaignRef } from "@/lib/product-code";
import { filasDeMetaDirecto } from "./meta-directo";

/**
 * El token de Meta directo de la organización, si lo hay.
 *
 * Si la tabla todavía no existe (se despliega el código antes de correr el
 * SQL) o falla la lectura, se sigue por Windsor: una conexión nueva no puede
 * dejar a Meta sin datos.
 */
export async function tokenDeMetaDirecto(organizationId: string): Promise<string | null> {
  try {
    const c = await db.metaConnection.findUnique({ where: { organizationId }, select: { token: true } });
    return c?.token ?? null;
  } catch {
    return null;
  }
}

// Vuelca lo que trae Windsor en el modelo de la app: una AdAccount por cuenta
// publicitaria, una Campaign por campaña y un MetricSnapshot por campaña y día.

// Cuántos días se escriben por vuelta.
const LOTE = 500;

const PLATFORM: Record<WindsorConnector, Platform> = {
  facebook: "META",
  tiktok: "TIKTOK",
};

// A qué producto pertenece una campaña.
//
// Primero por el código del nombre (ver product-code.ts): las campañas se
// llaman "134142 / TE GINSENG / ABO / COST CAP" y ese 134142 es el mismo
// producto en Meta y en TikTok, aunque el nombre esté escrito distinto.
// Cubre el 96,6% del gasto.
//
// Para el resto queda el cruce por nombre, probando primero los más largos:
// si existieran "TE" y "TE GINSENG", el corto haría match con todo y ganaría
// el equivocado.
/** Mayúsculas, sin tildes ni signos: «Cápsula» y «CAPSULA» son lo mismo. */
function plano(s: string): string {
  return ` ${s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()} `;
}

export function matchProduct(
  campaignName: string,
  products: {
    id: string;
    code: string;
    name: string;
    codigosAnteriores?: string[];
    aliasCampanas?: string[];
    sku?: string | null;
  }[]
) {
  // Un producto responde a su código actual y a los que usó antes: las
  // campañas viejas siguen llamándose con el código anterior y tienen que
  // caer en el mismo producto, no crear uno nuevo ni quedar sueltas.
  const codigosDe = (p: (typeof products)[number]) => [p.code, ...(p.codigosAnteriores ?? [])];

  const ref = parseCampaignRef(campaignName);
  if (ref) {
    const porCodigo = products.find((p) => codigosDe(p).includes(ref.code));
    if (porCodigo) return porCodigo.id;
    // El número de la campaña suele ser el SKU de Dropi («172740/KIT PUFFY
    // PAINT/…»). Si ya hay una ficha con ese SKU, es esa: el 27-nov el reloj
    // creó «KIT PUFFY PAINT» aparte de «172740 - KIT DE PINTURA PUFFY» y las
    // ventas quedaron en una ficha y la pauta en la otra («sin pauta»).
    // También con el SKU de variante: «172740-NINO» responde a «172740».
    const porSku = products.find((p) => codigosDeSku(p.sku).includes(ref.code));
    if (porSku) return porSku.id;
  }

  const haystack = campaignName.toUpperCase();
  const ordered = [...products].sort((a, b) => b.name.length - a.name.length);

  for (const product of ordered) {
    if (codigosDe(product).some((c) => c && haystack.includes(c.toUpperCase()))) return product.id;
  }
  // Los otros nombres que el equipo usa en las campañas de prueba sin código
  // («VITAL DROP» para Vitaldrops). Palabras enteras y sin tildes; el alias
  // más largo gana, como con los nombres.
  const enPlano = plano(campaignName);
  const conAlias = products
    .flatMap((p) => (p.aliasCampanas ?? []).map((a) => ({ id: p.id, alias: plano(a) })))
    .filter((x) => x.alias.trim().length >= 3)
    .sort((a, b) => b.alias.length - a.alias.length);
  for (const x of conAlias) if (enPlano.includes(x.alias)) return x.id;
  for (const product of ordered) {
    if (product.name.length >= 4 && haystack.includes(product.name.toUpperCase())) {
      return product.id;
    }
  }
  return null;
}

export async function syncWindsorConnector(
  organizationId: string,
  connector: WindsorConnector,
  datePreset = "last_7dT"
) {
  // Con token de Meta guardado en Conexiones, Meta se lee directo de su API y
  // no de Windsor (meta-directo.ts). Las filas tienen la misma forma, así que
  // todo lo de abajo —campañas, productos, días— es igual para las dos.
  const tokenMeta = connector === "facebook" ? await tokenDeMetaDirecto(organizationId) : null;
  const rows = tokenMeta
    ? await filasDeMetaDirecto(tokenMeta, datePreset)
    : await fetchWindsorRows(connector, datePreset);
  const platform = PLATFORM[connector];

  if (rows.length === 0) {
    // CERO FILAS NO ES "NADA NUEVO". ES UNA ALARMA.
    //
    // Antes esto devolvía éxito y se terminaba la función. El programador marca
    // una fuente como OK cuando la llamada no lanza, así que una cuenta que
    // dejó de alimentar por completo se veía idéntica a una tranquila: el panel
    // decía "sincronizado hace 0 minutos, sin error".
    //
    // Pasó de verdad. TikTok dejó de traer datos el 4 de octubre a las 7 de la
    // mañana y nadie se enteró hasta que el dueño miró el panel al día
    // siguiente: 111 ventas en la tienda y TikTok en cero. Durante día y medio
    // el CPA general se calculó dividiendo TODAS las ventas por el gasto de
    // Meta solo, así que salía bastante más bajo que el real. Un número
    // optimista y silencioso es peor que un error a la vista.
    //
    // LA SEÑAL ES LA LISTA DE CUENTAS, NO LA ANTIGÜEDAD DEL ÚLTIMO DATO.
    //
    // La primera versión de esta alarma esperaba 72 horas sin datos antes de
    // avisar, y el dueño lo notó en 24. Pero hay una señal mucho más limpia:
    // un conector sano devuelve SUS CUENTAS aunque no haya gasto nuevo —el de
    // Meta devolvió once cuentas y setenta y tres campañas con cero
    // instantáneas nuevas—. Cero filas de punta a punta significa que Windsor
    // ni siquiera sabe qué cuentas tiene.
    //
    // Se compara contra las cuentas que YA guardamos: si alguna vez esta
    // plataforma trajo cuentas y hoy no trae ni una fila, está rota. Una cuenta
    // nueva que todavía no conectó nada no dispara nada, porque no hay con qué
    // comparar.
    const conectadas = await db.adAccount.count({ where: { organizationId, platform } });
    if (conectadas > 0) {
      throw new Error(
        tokenMeta
          ? `Meta directo no devolvió ninguna fila y hay ${conectadas} cuenta${conectadas === 1 ? "" : "s"} de Meta. ` +
              `Revisá que el usuario del sistema tenga asignadas las cuentas publicitarias.`
          : `Windsor no devolvió ninguna fila para ${connector}, ni siquiera la lista de cuentas, ` +
              `y esta organización tiene ${conectadas} conectada${conectadas === 1 ? "" : "s"}. ` +
              `Revisá esa conexión en Windsor.`,
      );
    }

    return { accounts: 0, campaigns: 0, snapshots: 0, cambiados: 0, cuentas: [] as string[] };
  }
  const products = await db.product.findMany({
    where: { organizationId },
    select: { id: true, code: true, name: true, codigosAnteriores: true, aliasCampanas: true, sku: true },
  });

  // Las campañas y los lotes que ya existen se leen de una vez al principio.
  //
  // Antes cada campaña hacía, en cada vuelta de 5 minutos, una lectura y un
  // upsert aunque nada hubiera cambiado: miles de viajes a la base por
  // corrida (más de tres millones de consultas acumuladas en Supabase). Ahora
  // se escribe solo la campaña nueva o la que cambió de nombre, producto,
  // lote o tipo.
  const [existentes, rondas] = await Promise.all([
    db.campaign.findMany({
      where: { adAccount: { organizationId, platform } },
      select: {
        id: true,
        adAccountId: true,
        externalId: true,
        name: true,
        productId: true,
        productManual: true,
        rondaId: true,
        tipoCampana: true,
      },
    }),
    db.ronda.findMany({
      where: { organizationId },
      select: { id: true, productId: true, numero: true },
    }),
  ]);
  const campanaPorClave = new Map(existentes.map((c) => [`${c.adAccountId}|${c.externalId}`, c]));
  const rondaPorClave = new Map(rondas.map((r) => [`${r.productId}|${r.numero}`, r.id]));
  let manuales: { id: string; nombre: string }[] | null = null;

  // Se cachean cuentas y campañas para no repetir la misma escritura por cada
  // fila: una campaña con 7 días trae 7 filas y es la misma campaña.
  const accountIds = new Map<string, string>();
  const campaignIds = new Map<string, string>();
  let snapshots = 0;
  const porGuardar: {
    campaignId: string;
    capturedAt: Date;
    spend: number;
    impressions: number;
    clicks: number;
    purchases: number;
    revenue: number;
  }[] = [];

  for (const row of rows) {
    let accountId = accountIds.get(row.account_id);
    if (!accountId) {
      const account = await db.adAccount.upsert({
        where: {
          organizationId_platform_externalId: {
            organizationId,
            platform,
            externalId: row.account_id,
          },
        },
        create: {
          organizationId,
          platform,
          externalId: row.account_id,
          name: row.account_name,
          // No hay token propio: la credencial vive en Windsor. connectedAt se
          // marca igual para que la cuenta figure como conectada en el panel.
          connectedAt: new Date(),
        },
        update: { name: row.account_name, connectedAt: new Date() },
        select: { id: true },
      });
      accountId = account.id;
      accountIds.set(row.account_id, accountId);
    }

    let campaignId = campaignIds.get(row.campaign_id);
    if (!campaignId) {
      const ref = parseCampaignRef(row.campaign);
      const productIdAuto = matchProduct(row.campaign, products);

      // Si alguien ya asignó el producto a mano desde Gestión de campañas, la
      // sincronización NO lo pisa — si no, la siguiente vuelta de 5 minutos
      // deshace la corrección.
      const existing = campanaPorClave.get(`${accountId}|${row.campaign_id}`);
      const productIdFinal = existing?.productManual ? existing.productId : productIdAuto;

      // A qué lote pertenece, si el nombre trae la nomenclatura {código}-{n}.
      // Es lo que permite saber después quién hizo esta campaña.
      let rondaId: string | null = null;
      if (ref?.lote != null && productIdFinal) {
        rondaId = rondaPorClave.get(`${productIdFinal}|${ref.lote}`) ?? null;
      }

      if (!existing) {
        const campaign = await db.campaign.upsert({
          where: { adAccountId_externalId: { adAccountId: accountId, externalId: row.campaign_id } },
          create: {
            adAccountId: accountId,
            externalId: row.campaign_id,
            name: row.campaign,
            status: "ACTIVE",
            productId: productIdAuto,
            rondaId,
            tipoCampana: ref?.tipo ?? null,
          },
          update: {},
          select: { id: true },
        });
        campaignId = campaign.id;
      } else {
        campaignId = existing.id;
        const cambios: { name?: string; productId?: string | null; rondaId?: string; tipoCampana?: string } = {};
        if (existing.name !== row.campaign) cambios.name = row.campaign;
        if (!existing.productManual && existing.productId !== productIdAuto) cambios.productId = productIdAuto;
        if (rondaId && existing.rondaId !== rondaId) cambios.rondaId = rondaId;
        if (ref?.tipo && existing.tipoCampana !== ref.tipo) cambios.tipoCampana = ref.tipo;
        if (Object.keys(cambios).length > 0) {
          await db.campaign.update({ where: { id: existing.id }, data: cambios });
        }
      }
      campaignIds.set(row.campaign_id, campaignId);

      // La campaña recién apareció: si había una fila manual de "gestión de
      // campañas" (importada de Notion) esperándola por nombre, ya no hace
      // falta — se borra para no duplicarla en la lista. Se compara por
      // nombre normalizado porque mayúsculas y espacios casi nunca coinciden
      // letra por letra entre lo que escribió el equipo en Notion y el
      // nombre real de la campaña.
      if (!existing) {
        manuales ??= await db.campanaManual.findMany({
          where: { organizationId },
          select: { id: true, nombre: true },
        });
        const candidatas: { id: string; nombre: string }[] = manuales;
        const objetivo = normalizar(row.campaign);
        const aBorrar: string[] = candidatas.filter((c) => normalizar(c.nombre) === objetivo).map((c) => c.id);
        if (aBorrar.length > 0) {
          await db.campanaManual.deleteMany({ where: { id: { in: aBorrar } } });
          manuales = manuales.filter((c) => !aBorrar.includes(c.id));
        }
      }
    }

    // La fecha se guarda a medianoche UTC y es parte de la clave: volver a
    // sincronizar el mismo día pisa la fila en vez de duplicarla. Importa
    // porque Meta ajusta las compras con días de retraso.
    porGuardar.push({
      campaignId,
      capturedAt: new Date(`${row.date}T00:00:00.000Z`),
      spend: row.spend,
      impressions: Math.round(row.impressions),
      clicks: Math.round(row.clicks),
      purchases: Math.round(row.actions_purchase),
      revenue: row.action_values_purchase,
    });
  }

  // Los días se escriben por lotes y no de a uno.
  //
  // De a uno eran ~4.300 viajes al pooler para TikTok (615 campañas por 7
  // días) y la corrida no llegaba a terminar: cada despliegue la cortaba a
  // mitad de camino y el conector nunca registraba una sincronización buena.
  //
  // Se borra y se vuelve a insertar en vez de actualizar fila por fila: lo
  // que dice Windsor reemplaza por completo lo que había para esos días, así
  // que no hay nada que conservar.
  //
  // Y solo lo que CAMBIÓ. Antes se reescribían todos los días de todas las
  // campañas en cada vuelta aunque fueran idénticos: miles de escrituras cada
  // pocos minutos, y cada escritura vacía la memoria de cálculo de las
  // pantallas (src/lib/memoria.ts), así que después de cada sync la primera
  // persona que abría el panel esperaba el cálculo entero. Ahora se compara
  // contra lo guardado y se escribe la diferencia; si nada cambió, no se toca
  // la base y las pantallas siguen calculadas.
  const fechas = [...new Set(porGuardar.map((s) => s.capturedAt.getTime()))].map((t) => new Date(t));
  const previos = fechas.length
    ? await db.metricSnapshot.findMany({
        where: { campaignId: { in: [...campaignIds.values()] }, capturedAt: { in: fechas } },
        select: { campaignId: true, capturedAt: true, spend: true, impressions: true, clicks: true, purchases: true, revenue: true },
      })
    : [];
  const previoDe = new Map(previos.map((p) => [`${p.campaignId}|${p.capturedAt.getTime()}`, p]));
  const igual = (a: number, b: number) => Math.abs(a - b) < 0.005;
  // Una campaña puede venir dos veces el mismo día (dos filas de Windsor): se
  // queda la última, que es lo que hacía el borrar-y-escribir de antes.
  const unicos = new Map(porGuardar.map((s) => [`${s.campaignId}|${s.capturedAt.getTime()}`, s]));
  const aEscribir = [...unicos.entries()]
    .filter(([k, s]) => {
      const p = previoDe.get(k);
      return (
        !p ||
        !igual(p.spend, s.spend) ||
        p.impressions !== s.impressions ||
        p.clicks !== s.clicks ||
        p.purchases !== s.purchases ||
        !igual(p.revenue, s.revenue)
      );
    })
    .map(([, s]) => s);
  const cambiados = aEscribir.length;

  for (let i = 0; i < aEscribir.length; i += LOTE) {
    const lote = aEscribir.slice(i, i + LOTE);
    await db.metricSnapshot.deleteMany({
      where: {
        OR: lote.map((s) => ({ campaignId: s.campaignId, capturedAt: s.capturedAt })),
      },
    });
    await db.metricSnapshot.createMany({ data: lote });
    snapshots += lote.length;
  }

  return {
    accounts: accountIds.size,
    campaigns: campaignIds.size,
    snapshots,
    cambiados,
    // Qué cuentas vinieron en ESTA respuesta, por su id de la plataforma.
    // Lo usa el botón «Sincronizar ahora» para poder contestar algo útil
    // cuando una cuenta no aparece: la diferencia entre «no hay datos» y
    // «Windsor contestó bien y esta cuenta no venía» es todo el diagnóstico.
    cuentas: [...accountIds.keys()],
  };
}

/** Vuelve a cruzar campañas con productos — se llama al crear un producto. */
export async function relinkCampaignsToProducts(organizationId: string) {
  const [products, campaigns] = await Promise.all([
    db.product.findMany({
      where: { organizationId },
      select: { id: true, code: true, name: true, codigosAnteriores: true, aliasCampanas: true, sku: true },
    }),
    db.campaign.findMany({
      where: { adAccount: { organizationId } },
      select: { id: true, name: true, productId: true, productManual: true },
    }),
  ]);

  let linked = 0;
  for (const campaign of campaigns) {
    // Asignada a mano: se respeta, el auto-match no la toca.
    if (campaign.productManual) continue;
    const productId = matchProduct(campaign.name, products);
    if (productId && productId !== campaign.productId) {
      await db.campaign.update({ where: { id: campaign.id }, data: { productId } });
      linked += 1;
    }
  }
  return { linked };
}

export type WindsorRowForTest = WindsorRow;
