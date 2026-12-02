import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * Para el asistente de «este producto sale sin pauta y sí tiene».
 *
 * Contesta dos cosas: cuánto gasto tiene HOY enlazado el producto (para saber
 * si ya quedó), y qué campañas que gastaron en los últimos 14 días podrían ser
 * suyas: las que no tienen producto y las que están enlazadas a OTRO producto
 * pero llevan su SKU o su nombre en el nombre de campaña.
 *
 * Los dos casos salieron el 1-dic. «GHM · GUANTE HAND M · …» gastaba sin
 * producto mientras GUANTE RENOVA salía sin pauta; y las campañas
 * «172740/KIT PUFFY PAINT/…» habían caído en una ficha duplicada mientras las
 * ventas estaban en «172740 - KIT DE PINTURA PUFFY».
 */

const DIAS = 14;

function plano(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

/** Palabras que no dicen de qué producto es una campaña. */
const VACIAS = new Set([
  "CBO", "ABO", "TEST", "TESTEO", "COPIA", "COPY", "OF", "DE", "LA", "EL", "LOS", "LAS", "CON", "PARA",
  "KIT", "SET", "PRO", "EC", "OK", "WB", "L01", "ADVANCED", "DEEP", "POCKET", "COST", "CAP",
]);

function palabras(s: string) {
  return plano(s)
    .split(" ")
    .filter((w) => w.length >= 3 && !VACIAS.has(w) && !/^\d{1,2}$/.test(w));
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const productId = req.nextUrl.searchParams.get("productId");
  if (!productId) return NextResponse.json({ error: "Falta el producto." }, { status: 400 });

  const producto = await db.product.findFirst({
    where: { id: productId, organizationId: session.organizationId },
    select: { id: true, name: true, code: true, sku: true },
  });
  if (!producto) return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });

  const desde = new Date(Date.now() - DIAS * 24 * 3600 * 1000);
  const gastos = await db.metricSnapshot.groupBy({
    by: ["campaignId"],
    where: {
      capturedAt: { gte: desde },
      spend: { gt: 0 },
      campaign: { adAccount: { organizationId: session.organizationId } },
    },
    _sum: { spend: true },
  });
  const gastoDe = new Map(gastos.map((g) => [g.campaignId, g._sum.spend ?? 0]));

  const campanas = await db.campaign.findMany({
    where: { id: { in: [...gastoDe.keys()] } },
    select: {
      id: true,
      name: true,
      productId: true,
      product: { select: { name: true } },
      adAccount: { select: { name: true, platform: true } },
    },
  });

  const gastoEnlazado = campanas
    .filter((c) => c.productId === producto.id)
    .reduce((s, c) => s + (gastoDe.get(c.id) ?? 0), 0);

  const codigos = [producto.sku, producto.code]
    .filter((c): c is string => Boolean(c && c.trim()))
    .map((c) => plano(c));
  const suyas = new Set(palabras(producto.name));

  const candidatas = campanas
    .filter((c) => c.productId !== producto.id)
    .map((c) => {
      const nombre = plano(c.name);
      const porCodigo = codigos.some((cod) => cod.length >= 4 && ` ${nombre} `.includes(` ${cod} `));
      const comunes = palabras(c.name).filter((w) => suyas.has(w)).length;
      const puntaje = (porCodigo ? 10 : 0) + comunes * 2 + (c.productId ? 0 : 1);
      return {
        id: c.id,
        nombre: c.name,
        cuenta: c.adAccount.name.trim(),
        plataforma: c.adAccount.platform,
        gasto: Math.round((gastoDe.get(c.id) ?? 0) * 100) / 100,
        productoActual: c.product?.name ?? null,
        parecida: porCodigo || comunes > 0,
        puntaje,
      };
    })
    // Enlazada a otro producto solo se ofrece si se parece: si no, se estaría
    // invitando a sacarle la pauta a un producto que sí era el suyo.
    .filter((c) => c.parecida || c.productoActual == null)
    .sort((a, b) => b.puntaje - a.puntaje || b.gasto - a.gasto)
    .slice(0, 10);

  return NextResponse.json({
    producto: { id: producto.id, nombre: producto.name, sku: producto.sku, code: producto.code },
    dias: DIAS,
    gastoEnlazado: Math.round(gastoEnlazado * 100) / 100,
    candidatas,
  });
}
