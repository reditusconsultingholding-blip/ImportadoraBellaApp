/**
 * El asistente que guía a arreglar un problema de datos (Sebastian, 1-dic:
 * «un pop up que los guíe cuando pase esto, que diga cómo solucionarlo en
 * tiempo real… y la posibilidad de revisarlo en tiempo real o decirle voy a
 * intentar en la próxima recarga de Windsor, 15 o 30 minutos»).
 *
 * Nació de dos mensajes de Emilia del 1-dic: el panel le decía que una cuenta
 * no estaba conectada mientras Windsor la mostraba conectada, y había productos
 * que salían «sin pauta» teniendo pauta. Los dos casos tienen arreglo de su
 * lado, pero ninguno se adivina: hace falta que alguien le pregunte lo justo
 * y le diga, al final, si quedó.
 *
 * Este módulo es lo que comparten las tarjetas que abren el asistente y el
 * asistente mismo: el evento para abrirlo y la revisión programada, que se
 * guarda en el navegador para sobrevivir a un cambio de pantalla o a una
 * recarga.
 */

export type CasoCuenta = {
  tipo: "cuenta";
  id: string;
  nombre: string;
  platform: "META" | "TIKTOK";
  externalId: string;
  /** «26 de noviembre», ya en palabras. */
  ultimoDia: string | null;
};

export type CasoProducto = {
  tipo: "producto";
  productId: string;
  nombre: string;
  sku: string | null;
};

export type CasoArreglo = CasoCuenta | CasoProducto;

export type RevisionProgramada = {
  caso: CasoArreglo;
  /** Epoch en milisegundos. */
  en: number;
};

export const EVENTO_ABRIR = "jarvis:asistente-arreglo";
export const CLAVE_REVISION = "asistente-arreglo:revision";

export function abrirAsistente(caso: CasoArreglo, opciones?: { automatico?: boolean }) {
  window.dispatchEvent(
    new CustomEvent(EVENTO_ABRIR, { detail: { caso, automatico: Boolean(opciones?.automatico) } }),
  );
}

export function claveDelCaso(caso: CasoArreglo) {
  return caso.tipo === "cuenta" ? `cuenta:${caso.id}` : `producto:${caso.productId}`;
}

export function leerRevision(): RevisionProgramada | null {
  try {
    const crudo = localStorage.getItem(CLAVE_REVISION);
    if (!crudo) return null;
    const r = JSON.parse(crudo) as RevisionProgramada;
    return r && r.caso && typeof r.en === "number" ? r : null;
  } catch {
    return null;
  }
}

export function guardarRevision(r: RevisionProgramada | null) {
  try {
    if (r) localStorage.setItem(CLAVE_REVISION, JSON.stringify(r));
    else localStorage.removeItem(CLAVE_REVISION);
  } catch {
    /* sin almacenamiento: la revisión vive mientras la pestaña siga abierta */
  }
  window.dispatchEvent(new Event(CLAVE_REVISION));
}

/** Dónde se ve el gasto real de la cuenta, en la plataforma. */
export function enlaceAdministrador(c: CasoCuenta) {
  return c.platform === "META"
    ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(c.externalId)}`
    : `https://ads.tiktok.com/i18n/dashboard?aadvid=${encodeURIComponent(c.externalId)}`;
}
