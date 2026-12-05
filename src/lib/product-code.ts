// Cómo se sabe a qué producto pertenece una campaña.
//
// Se investigó el camino "oficial" primero y no existe: las órdenes de Shopify
// vienen con landingPageUrl, referrerUrl y customerJourneySummary en null
// (Funnelish y Releasit las crean por API, sin navegación), y el link_url de
// Windsor volvió vacío en los 150+ anuncios que se probaron. No hay un link
// que cruzar.
//
// Lo que sí existe es la convención que el equipo ya usa en cada campaña:
//
//   134142 / TE GINSENG / ABO / TEST / 05-06-2026
//   ^^^^^^   ^^^^^^^^^^
//   código   producto
//
// El separador es "/" y el primer segmento es un número interno que se repite
// en todas las campañas del mismo producto, en Meta y en TikTok. Es más
// confiable que el nombre: "114962/345/..." y "114962 / CREMA 345 /..." son el
// mismo producto escrito distinto, y el código los une igual.
//
// Cubre el 89,9% de las campañas y el 96,6% del gasto.

export type CampaignRef = {
  code: string;
  name: string;
  /** Número de lote, cuando el código trae el sufijo "-N" (134142-1). */
  lote: number | null;
  /** TESTEO | OPTIMIZACION | ESCALADO, cuando algún segmento lo dice. */
  tipo: string | null;
};

// El código a veces trae el lote pegado con un guion: "134142-1 / NIDA / ...".
// Es la nomenclatura que el equipo copia al nombrar la campaña (ver
// src/lib/nomenclatura.ts) — retrocompatible: sin el sufijo, lote queda null
// y el resto sigue funcionando igual que antes.
const CODE_CON_LOTE = /^(\d{3,8})-(\d{1,3})$/;

const TIPO_RE = /\b(TESTEO|TEST|OPTIMIZACION|OPTIMIZACIÓN|OPT|ESCALADO|ESC|SCALING|SURFING SCALING)\b/;

function tipoDesde(texto: string): string | null {
  const m = TIPO_RE.exec(texto.toUpperCase());
  if (!m) return null;
  const palabra = m[1];
  if (palabra === "TESTEO" || palabra === "TEST") return "TESTEO";
  if (palabra.startsWith("OPT")) return "OPTIMIZACION";
  return "ESCALADO";
}

/**
 * Los códigos de campaña a los que responde un SKU.
 *
 * El SKU viene de la primera variante en Shopify y en Dropi las variantes
 * llevan el número del producto y un sufijo: «172740-NINO». Las campañas, en
 * cambio, usan solo el número («172740/KIT PUFFY PAINT/…»). El 4-dic el
 * catálogo cambió el SKU del Puffy de «172740» a «172740-NINO», el SKU dejó de
 * coincidir y el reloj volvió a crear la ficha repetida «KIT PUFFY PAINT».
 * Por eso el número base cuenta también, pero solo si es un número de verdad
 * (cuatro cifras o más): «Body_Compre_colom123456-0» o «-6» no son de Dropi.
 */
export function codigosDeSku(sku: string | null | undefined): string[] {
  const s = sku?.trim();
  if (!s) return [];
  const base = /^(\d{4,})-/.exec(s)?.[1];
  return base ? [s, base] : [s];
}

/** Saca código, lote y nombre de producto del nombre de una campaña. */
export function parseCampaignRef(campaignName: string): CampaignRef | null {
  const parts = campaignName
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;

  const primerSegmento = parts[0];
  let code: string;
  let lote: number | null = null;
  const conLote = CODE_CON_LOTE.exec(primerSegmento);
  if (conLote) {
    code = conLote[1];
    lote = Number(conLote[2]);
  } else if (/^\d{3,8}$/.test(primerSegmento)) {
    code = primerSegmento;
  } else {
    return null;
  }

  const name = limpiarNombre(parts[1]);
  if (name.length < 2) return null;

  const tipo = tipoDesde(campaignName);

  return { code, name, lote, tipo };
}

// "ARENCIA MOCHI TESTEO" -> "ARENCIA MOCHI". Las campañas a veces arrastran la
// etapa en el mismo segmento del producto; no es parte del nombre.
const COLAS = /\s+(TESTEO|TEST|ESCALADO|ESC)$/;

function limpiarNombre(raw: string) {
  let n = raw.replace(/\s+/g, " ").trim().toUpperCase();
  while (COLAS.test(n)) n = n.replace(COLAS, "");
  return n.trim();
}

/** Quita acentos y puntuación para poder comparar contra el catálogo. */
export function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/**
 * Elige, entre los nombres con que aparece un mismo código, cuál usar.
 * Gana el más repetido; si empatan, el más descriptivo (el más largo), porque
 * entre "345" y "CREMA 345" el segundo dice algo.
 */
export function nombreCanonico(nombres: string[]) {
  const cuenta = new Map<string, number>();
  for (const n of nombres) cuenta.set(n, (cuenta.get(n) ?? 0) + 1);
  return [...cuenta.entries()].sort(
    (a, b) => b[1] - a[1] || b[0].length - a[0].length
  )[0][0];
}

/**
 * Busca el producto del catálogo de Shopify que corresponde a un nombre de
 * campaña, para traerle precio y costo reales.
 *
 * Se acepta que uno contenga al otro: la campaña dice "TE GINSENG" y Shopify
 * "Té Ginseng Rojo 30 Sobres". Entre varios candidatos gana el título más
 * corto, que es el menos específico de más y por lo tanto el más probable.
 */
export function buscarEnCatalogo<T extends { title: string }>(
  nombreProducto: string,
  catalogo: T[]
): T | null {
  const objetivo = normalizar(nombreProducto);
  if (objetivo.length < 3) return null;

  const candidatos = catalogo.filter((p) => {
    const titulo = normalizar(p.title);
    return titulo.includes(objetivo) || objetivo.includes(titulo);
  });
  if (candidatos.length === 0) return null;

  return candidatos.sort((a, b) => a.title.length - b.title.length)[0];
}
