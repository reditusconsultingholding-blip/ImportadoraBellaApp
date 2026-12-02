"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { pasosParaReconectar } from "@/lib/pasos-reconectar";
import {
  CLAVE_REVISION,
  EVENTO_ABRIR,
  claveDelCaso,
  enlaceAdministrador,
  guardarRevision,
  leerRevision,
  type CasoArreglo,
  type CasoCuenta,
  type CasoProducto,
  type RevisionProgramada,
} from "@/lib/asistente-arreglos";

// EL ASISTENTE QUE GUÍA A ARREGLAR UN PROBLEMA DE DATOS (ver
// lib/asistente-arreglos.ts). Vive en el layout y no en el panel para que la
// revisión programada —«vuelve a mirar en 15 minutos»— corra en cualquier
// pantalla en la que esté la persona cuando se cumpla el tiempo.
//
// Lo que hace distinto a un aviso con pasos: PREGUNTA PRIMERO. La mitad de las
// veces que una cuenta «no entrega datos» la cuenta simplemente no gastó —
// Windsor solo devuelve cuentas con movimiento— y no hay nada que reconectar.
// Y TERMINA REVISANDO: el último paso no es «listo», es preguntarle a Windsor
// en ese momento si la cuenta volvió, y decir la verdad si todavía no.

const RECARGAS = [15, 30] as const;

type Resultado = { ok: boolean; mensaje: string } | null;

type Candidata = {
  id: string;
  nombre: string;
  cuenta: string;
  plataforma: "META" | "TIKTOK";
  gasto: number;
  productoActual: string | null;
  parecida: boolean;
};

type DatosPauta = {
  producto: { id: string; nombre: string; sku: string | null; code: string };
  dias: number;
  gastoEnlazado: number;
  candidatas: Candidata[];
};

const dinero = (n: number) =>
  n.toLocaleString("es-EC", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const hora = (ms: number) =>
  new Date(ms).toLocaleTimeString("es-EC", { hour: "numeric", minute: "2-digit" });

/** Pregunta en el momento. La usan el botón y la revisión programada. */
async function revisarCuenta(c: CasoCuenta): Promise<Resultado> {
  try {
    const res = await fetch(`/api/accounts/${c.id}/sync`, { method: "POST" });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, mensaje: j.error ?? `El servidor respondió ${res.status}.` };
    return { ok: Boolean(j.vino), mensaje: j.mensaje ?? "" };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : String(e) };
  }
}

async function leerPauta(c: CasoProducto): Promise<DatosPauta | { error: string }> {
  try {
    const res = await fetch(`/api/asistente/pauta?productId=${encodeURIComponent(c.productId)}`, {
      cache: "no-store",
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { error: j.error ?? `El servidor respondió ${res.status}.` };
    return j as DatosPauta;
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export default function AsistenteArreglos({ puedeArreglar }: { puedeArreglar: boolean }) {
  const router = useRouter();
  const enElNavegador = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [caso, setCaso] = useState<CasoArreglo | null>(null);
  /** El resultado con el que se abre cuando lo abre una revisión programada. */
  const [resultadoInicial, setResultadoInicial] = useState<Resultado>(null);
  const [revision, setRevision] = useState<RevisionProgramada | null>(null);
  const [revisandoSola, setRevisandoSola] = useState(false);

  useEffect(() => {
    const abrir = (e: Event) => {
      const d = (e as CustomEvent).detail as { caso: CasoArreglo; automatico: boolean };
      if (!d?.caso) return;
      setResultadoInicial(null);
      setCaso(d.caso);
    };
    const leer = () => setRevision(leerRevision());
    leer();
    window.addEventListener(EVENTO_ABRIR, abrir);
    window.addEventListener(CLAVE_REVISION, leer);
    window.addEventListener("storage", leer);
    return () => {
      window.removeEventListener(EVENTO_ABRIR, abrir);
      window.removeEventListener(CLAVE_REVISION, leer);
      window.removeEventListener("storage", leer);
    };
  }, []);

  // La revisión programada: cuando se cumple, se pregunta sola y se abre el
  // asistente con lo que contestó — bien o mal, la persona se entera.
  const correrRevision = useCallback(async () => {
    const r = leerRevision();
    if (!r || revisandoSola) return;
    setRevisandoSola(true);
    guardarRevision(null);
    let resultado: Resultado;
    if (r.caso.tipo === "cuenta") {
      resultado = await revisarCuenta(r.caso);
    } else {
      const d = await leerPauta(r.caso);
      resultado =
        "error" in d
          ? { ok: false, mensaje: d.error }
          : d.gastoEnlazado > 0
            ? { ok: true, mensaje: `${r.caso.nombre} ya tiene ${dinero(d.gastoEnlazado)} de pauta enlazada.` }
            : { ok: false, mensaje: `${r.caso.nombre} todavía no tiene ninguna campaña con gasto enlazada.` };
    }
    setRevisandoSola(false);
    if (resultado?.ok) router.refresh();
    setResultadoInicial(resultado);
    setCaso(r.caso);
  }, [revisandoSola, router]);

  useEffect(() => {
    if (!revision) return;
    const falta = revision.en - Date.now();
    const t = setTimeout(() => void correrRevision(), Math.max(0, falta));
    return () => clearTimeout(t);
  }, [revision, correrRevision]);

  const cerrar = () => {
    setCaso(null);
    setResultadoInicial(null);
  };

  useEffect(() => {
    if (!caso) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [caso]);

  if (!enElNavegador) return null;

  return (
    <>
      {revision && !caso && (
        <div className="fixed bottom-4 left-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs shadow-[var(--shadow-pop)]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
          </span>
          <span className="text-foreground">
            {revisandoSola
              ? `Revisando ${revision.caso.nombre}…`
              : `Reviso ${revision.caso.nombre} a las ${hora(revision.en)}`}
          </span>
          <button type="button" onClick={() => void correrRevision()} className="text-accent hover:underline">
            Revisar ya
          </button>
          <button type="button" onClick={() => guardarRevision(null)} className="text-muted hover:text-foreground">
            Cancelar
          </button>
        </div>
      )}

      {caso &&
        createPortal(
          <div
            className="fixed inset-0 z-[66] flex items-end justify-center bg-black/60 p-3 sm:items-center"
            onClick={cerrar}
          >
            <div
              role="dialog"
              aria-label="Arreglemos esto juntos"
              className="flex max-h-[calc(100vh-24px)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[var(--shadow-pop)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 bg-brand-navy px-5 py-3.5 text-white">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
                    Arreglemos esto juntos
                  </p>
                  <p className="text-base font-semibold leading-snug">
                    {caso.tipo === "cuenta"
                      ? `${caso.nombre} no está entregando datos`
                      : `${caso.nombre} sale «sin pauta»`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={cerrar}
                  aria-label="Cerrar"
                  className="rounded-md px-2 py-1 text-white/70 hover:bg-white/10 hover:text-white"
                >
                  ✕
                </button>
              </div>
              <div className="overflow-y-auto px-5 py-4">
                {caso.tipo === "cuenta" ? (
                  <FlujoCuenta
                    key={claveDelCaso(caso)}
                    caso={caso}
                    puedeArreglar={puedeArreglar}
                    resultadoInicial={resultadoInicial}
                    alTerminar={() => router.refresh()}
                    cerrar={cerrar}
                  />
                ) : (
                  <FlujoProducto
                    key={claveDelCaso(caso)}
                    caso={caso}
                    puedeArreglar={puedeArreglar}
                    resultadoInicial={resultadoInicial}
                    alTerminar={() => router.refresh()}
                    cerrar={cerrar}
                  />
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/* ─────────────────────────── piezas comunes ─────────────────────────── */

function Boton({
  children,
  onClick,
  primario,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  primario?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:opacity-50 ${
        primario
          ? "bg-accent text-white hover:opacity-90"
          : "border border-border text-foreground hover:bg-background"
      }`}
    >
      {children}
    </button>
  );
}

function Programar({ caso, alProgramar }: { caso: CasoArreglo; alProgramar: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {RECARGAS.map((m) => (
        <Boton
          key={m}
          onClick={() => {
            guardarRevision({ caso, en: Date.now() + m * 60 * 1000 });
            alProgramar();
          }}
        >
          Revisar sola en {m} min
        </Boton>
      ))}
    </div>
  );
}

function Listo({ texto, cerrar }: { texto: string; cerrar: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-good">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-good-bg">✓</span>
        Quedó arreglado
      </p>
      <p className="text-sm text-muted">{texto}</p>
      <Boton primario onClick={cerrar}>
        Cerrar
      </Boton>
    </div>
  );
}

function Programado({ cerrar }: { cerrar: () => void }) {
  const r = leerRevision();
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm font-semibold text-foreground">Listo, lo reviso yo.</p>
      <p className="text-sm text-muted">
        {r ? `A las ${hora(r.en)} ` : "En un rato "}le vuelvo a preguntar a Windsor, aunque estés en otra
        pantalla, y te abro este mismo cuadro con lo que conteste. Abajo a la izquierda vas a ver el
        recordatorio; desde ahí lo puedes revisar antes o cancelar.
      </p>
      <Boton primario onClick={cerrar}>
        Entendido
      </Boton>
    </div>
  );
}

function Pasos({ actual, total }: { actual: number; total: number }) {
  return (
    <div className="mb-3 flex items-center gap-1.5">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 flex-1 rounded-full ${i <= actual ? "bg-accent" : "bg-border"}`}
        />
      ))}
    </div>
  );
}

/* ─────────────────────────── cuenta sin datos ─────────────────────────── */

type EtapaCuenta = "pregunta" | "pasos" | "revisar" | "listo" | "programado" | "apagada";

function FlujoCuenta({
  caso,
  puedeArreglar,
  resultadoInicial,
  alTerminar,
  cerrar,
}: {
  caso: CasoCuenta;
  puedeArreglar: boolean;
  resultadoInicial: Resultado;
  alTerminar: () => void;
  cerrar: () => void;
}) {
  const conector = caso.platform === "META" ? "Facebook Ads" : "TikTok Ads";
  const administrador = caso.platform === "META" ? "Administrador de anuncios de Meta" : "TikTok Ads Manager";
  const desde = caso.ultimoDia ?? "el último día que trajo datos";

  // Los pasos de reconectar son los mismos del aviso y del PDF; el de
  // «compruébalo en Conexiones» y el del soporte los reemplaza la revisión de
  // acá, que es la misma pregunta hecha sin salir del cuadro.
  const todos = pasosParaReconectar({ nombre: caso.nombre, externalId: caso.externalId, ultimoDia: desde, conector });
  const pasos = todos.slice(0, 5);
  const soporte = todos[todos.length - 1];

  const [etapa, setEtapa] = useState<EtapaCuenta>(
    resultadoInicial ? (resultadoInicial.ok ? "listo" : "revisar") : "pregunta",
  );
  const [paso, setPaso] = useState(0);
  const [resultado, setResultado] = useState<Resultado>(resultadoInicial);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revisar() {
    setOcupado(true);
    setResultado(null);
    const r = await revisarCuenta(caso);
    setOcupado(false);
    setResultado(r);
    if (r?.ok) {
      setEtapa("listo");
      alTerminar();
    }
  }

  async function marcarApagada() {
    setOcupado(true);
    setError(null);
    const res = await fetch(`/api/accounts/${caso.id}/vigilancia`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accion: "apagada" }),
    });
    setOcupado(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "No se pudo guardar. Intenta de nuevo.");
      return;
    }
    setEtapa("apagada");
    alTerminar();
  }

  if (etapa === "listo") {
    return (
      <Listo
        cerrar={cerrar}
        texto={`Windsor ya devuelve ${caso.nombre}. Los números del panel se ponen al día en la próxima vuelta del reloj (un par de minutos) y el aviso rojo desaparece solo.`}
      />
    );
  }
  if (etapa === "programado") return <Programado cerrar={cerrar} />;
  if (etapa === "apagada") {
    return (
      <Listo
        cerrar={cerrar}
        texto={`Quedó anotado que ${caso.nombre} está apagada a propósito. El aviso se calla, y si la cuenta vuelve a gastar y a entregar datos, Jarvis la vuelve a vigilar sola.`}
      />
    );
  }

  if (etapa === "pregunta") {
    return (
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-muted">
          Antes de tocar nada, una pregunta. <span className="text-foreground">Windsor solo entrega las
          cuentas que tuvieron movimiento</span>: si la cuenta está pausada, en Windsor se ve conectada y
          aun así no llega ningún número. Eso no es una falla.
        </p>
        <div className="rounded-xl border border-border bg-background px-4 py-3">
          <p className="font-medium text-foreground">
            ¿{caso.nombre} gastó plata desde el {desde}?
          </p>
          <p className="mt-1 text-muted">
            Míralo en el {administrador}, con la cuenta {caso.externalId} y las fechas desde el {desde} hasta hoy.
          </p>
          <a
            href={enlaceAdministrador(caso)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block text-accent hover:underline"
          >
            Abrir la cuenta en el {administrador} ↗
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton primario onClick={() => setEtapa("pasos")}>
            Sí, está gastando
          </Boton>
          {puedeArreglar ? (
            <Boton disabled={ocupado} onClick={() => void marcarApagada()}>
              {ocupado ? "Guardando…" : "No gastó: está pausada"}
            </Boton>
          ) : null}
        </div>
        {!puedeArreglar && (
          <p className="text-xs text-muted">
            Si está pausada, pídele a alguien de dirección que la marque como apagada a propósito.
          </p>
        )}
        {error && <p className="text-xs text-critical">{error}</p>}
      </div>
    );
  }

  if (etapa === "pasos") {
    const p = pasos[paso];
    const ultimo = paso === pasos.length - 1;
    return (
      <div className="flex flex-col gap-3 text-sm">
        <Pasos actual={paso} total={pasos.length + 1} />
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          Paso {paso + 1} de {pasos.length + 1}
        </p>
        <p className="text-base font-semibold text-foreground">{p.titulo}</p>
        <p className="text-muted">{p.cuerpo}</p>
        {p.seVeAsi && (
          <p className="rounded-lg bg-background px-3 py-2 text-xs text-muted">
            <span className="text-foreground">Cómo sabes que salió: </span>
            {p.seVeAsi}
          </p>
        )}
        {paso === 0 && (
          <a
            href="https://onboard.windsor.ai/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            Abrir Windsor.ai ↗
          </a>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <Boton onClick={() => (paso === 0 ? setEtapa("pregunta") : setPaso(paso - 1))}>Atrás</Boton>
          <Boton primario onClick={() => (ultimo ? setEtapa("revisar") : setPaso(paso + 1))}>
            {ultimo ? "Listo, ahora revisemos" : "Hecho, siguiente"}
          </Boton>
          {!ultimo && (
            <button type="button" onClick={() => setEtapa("revisar")} className="text-xs text-muted hover:text-foreground">
              Ya lo hice, saltar a revisar
            </button>
          )}
        </div>
      </div>
    );
  }

  // etapa === "revisar"
  return (
    <div className="flex flex-col gap-3 text-sm">
      <Pasos actual={pasos.length} total={pasos.length + 1} />
      <p className="text-base font-semibold text-foreground">Revisemos si volvió</p>
      <p className="text-muted">
        Le pregunto a Windsor ahora mismo si está devolviendo {caso.nombre}. Si recién la reconectaste,
        Windsor suele tardar entre 15 y 30 minutos en recargar sus datos: si todavía no aparece, déjame
        revisarla sola en la próxima recarga.
      </p>

      {resultado && !resultado.ok && (
        <div className="rounded-lg border border-warning/40 bg-pending-bg px-3 py-2 text-xs text-foreground">
          <p className="font-medium">Todavía no.</p>
          <p className="mt-0.5 text-muted">{resultado.mensaje}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {puedeArreglar ? (
          <Boton primario disabled={ocupado} onClick={() => void revisar()}>
            {ocupado ? "Preguntándole a Windsor…" : resultado ? "Revisar otra vez" : "Revisar ahora"}
          </Boton>
        ) : (
          <p className="text-xs text-muted">
            Revisar en el momento es de dirección. El panel lo vuelve a mirar solo cada pocos minutos.
          </p>
        )}
        <Boton onClick={() => { setPaso(0); setEtapa("pasos"); }}>Ver los pasos otra vez</Boton>
      </div>

      {puedeArreglar && (
        <div className="mt-1 flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-xs text-muted">¿Prefieres que lo intente en la próxima recarga de Windsor?</p>
          <Programar caso={caso} alProgramar={() => setEtapa("programado")} />
        </div>
      )}

      {resultado && !resultado.ok && (
        <p className="mt-1 text-xs text-muted">
          <span className="text-foreground">Si pasada media hora sigue igual: </span>
          {soporte.cuerpo}
        </p>
      )}
    </div>
  );
}

/* ─────────────────────────── producto sin pauta ─────────────────────────── */

function FlujoProducto({
  caso,
  puedeArreglar,
  resultadoInicial,
  alTerminar,
  cerrar,
}: {
  caso: CasoProducto;
  puedeArreglar: boolean;
  resultadoInicial: Resultado;
  alTerminar: () => void;
  cerrar: () => void;
}) {
  const [datos, setDatos] = useState<DatosPauta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [enlazando, setEnlazando] = useState<string | null>(null);
  const [enlazadas, setEnlazadas] = useState<string[]>([]);
  const [etapa, setEtapa] = useState<"buscar" | "listo" | "programado">(
    resultadoInicial?.ok ? "listo" : "buscar",
  );

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    const d = await leerPauta(caso);
    setCargando(false);
    if ("error" in d) setError(d.error);
    else setDatos(d);
  }, [caso]);

  // La primera lectura, al abrir. Sin poner «cargando» dentro del efecto: ya
  // arranca en true.
  useEffect(() => {
    let vivo = true;
    void leerPauta(caso).then((d) => {
      if (!vivo) return;
      setCargando(false);
      if ("error" in d) setError(d.error);
      else setDatos(d);
    });
    return () => {
      vivo = false;
    };
  }, [caso]);

  async function enlazar(c: Candidata) {
    setEnlazando(c.id);
    setError(null);
    const res = await fetch(`/api/contenido/campanas/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origen: "sync", productId: caso.productId }),
    });
    setEnlazando(null);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? `El servidor respondió ${res.status}.`);
      return;
    }
    setEnlazadas((v) => [...v, c.id]);
    await cargar();
    alTerminar();
  }

  if (etapa === "listo") {
    return (
      <Listo
        cerrar={cerrar}
        texto={
          datos && datos.gastoEnlazado > 0
            ? `${caso.nombre} ya tiene ${dinero(datos.gastoEnlazado)} de pauta enlazada en los últimos ${datos.dias} días. Control publicitario lo muestra en cuanto se recalcula (un par de minutos).`
            : (resultadoInicial?.mensaje ?? `${caso.nombre} ya tiene pauta enlazada.`)
        }
      />
    );
  }
  if (etapa === "programado") return <Programado cerrar={cerrar} />;

  const sku = caso.sku ?? datos?.producto.sku ?? null;
  const parecidas = datos?.candidatas.filter((c) => c.parecida) ?? [];
  const otras = datos?.candidatas.filter((c) => !c.parecida) ?? [];

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="text-muted">
        Un producto sale «sin pauta» cuando tiene pedidos en Shopify y ninguna campaña con gasto
        enlazada a él. Casi siempre la campaña existe, pero su nombre no le dice a Jarvis de qué
        producto es. Busquémosla y enlacémosla.
      </p>

      {resultadoInicial && !resultadoInicial.ok && (
        <div className="rounded-lg border border-warning/40 bg-pending-bg px-3 py-2 text-xs">
          <p className="font-medium text-foreground">Revisé en la recarga y todavía no.</p>
          <p className="mt-0.5 text-muted">{resultadoInicial.mensaje}</p>
        </div>
      )}

      {datos && (
        <p className="rounded-lg bg-background px-3 py-2 text-xs text-muted">
          Pauta enlazada hoy a {caso.nombre} (últimos {datos.dias} días):{" "}
          <span className={`font-semibold ${datos.gastoEnlazado > 0 ? "text-good" : "text-critical"}`}>
            {dinero(datos.gastoEnlazado)}
          </span>
        </p>
      )}

      {cargando && !datos && <p className="text-muted">Buscando campañas que gastaron…</p>}

      {datos && parecidas.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="font-medium text-foreground">Estas campañas se parecen a {caso.nombre}</p>
          {parecidas.map((c) => (
            <FilaCandidata
              key={c.id}
              c={c}
              enlazada={enlazadas.includes(c.id)}
              ocupado={enlazando === c.id}
              puedeArreglar={puedeArreglar}
              enlazar={() => void enlazar(c)}
            />
          ))}
        </div>
      )}

      {datos && otras.length > 0 && (
        <details className="rounded-lg border border-border px-3 py-2" open={parecidas.length === 0}>
          <summary className="cursor-pointer text-xs text-muted">
            Otras campañas que gastaron y no tienen producto ({otras.length})
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            {otras.map((c) => (
              <FilaCandidata
                key={c.id}
                c={c}
                enlazada={enlazadas.includes(c.id)}
                ocupado={enlazando === c.id}
                puedeArreglar={puedeArreglar}
                enlazar={() => void enlazar(c)}
              />
            ))}
          </div>
        </details>
      )}

      {datos && datos.candidatas.length === 0 && (
        <p className="rounded-lg border border-border px-3 py-2 text-muted">
          No encontré ninguna campaña que haya gastado en los últimos {datos.dias} días sin producto o
          con el nombre de {caso.nombre}. Si la campaña es de hoy, Windsor puede tardar entre 15 y 30
          minutos en traerla.
        </p>
      )}

      <div className="rounded-lg bg-background px-3 py-2 text-xs text-muted">
        <span className="text-foreground">Para que no vuelva a pasar: </span>
        empieza el nombre de la campaña con {sku ? <>el SKU de Dropi, <b>{sku}</b>,</> : "el SKU de Dropi"} y
        después el producto. Por ejemplo: «{sku ?? "172740"}/{caso.nombre.replace(/^\d+\s*-\s*/, "")}/CBO/TEST/
        {new Date().toLocaleDateString("es-EC", { day: "2-digit", month: "2-digit", year: "2-digit" })}».
        Así Jarvis la enlaza solo.
      </div>

      {error && <p className="text-xs text-critical">{error}</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Boton
          primario
          disabled={cargando}
          onClick={async () => {
            await cargar();
            const d = await leerPauta(caso);
            if (!("error" in d) && d.gastoEnlazado > 0) {
              setDatos(d);
              setEtapa("listo");
              alTerminar();
            }
          }}
        >
          {cargando ? "Revisando…" : "Revisar ahora"}
        </Boton>
        <Link href="/dashboard/sin-nomenclatura" onClick={cerrar} className="text-xs text-accent hover:underline">
          Ver todas las campañas sin producto
        </Link>
      </div>
      {puedeArreglar && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted">¿La campaña es nueva y todavía no aparece? Lo reviso en la próxima recarga:</p>
          <Programar caso={caso} alProgramar={() => setEtapa("programado")} />
        </div>
      )}
    </div>
  );
}

function FilaCandidata({
  c,
  enlazada,
  ocupado,
  puedeArreglar,
  enlazar,
}: {
  c: Candidata;
  enlazada: boolean;
  ocupado: boolean;
  puedeArreglar: boolean;
  enlazar: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
      <div className="min-w-0">
        <p className="break-words font-medium text-foreground">{c.nombre}</p>
        <p className="text-[11px] text-muted">
          {c.plataforma === "META" ? "Meta" : "TikTok"} · {c.cuenta} · gastó {dinero(c.gasto)}
          {c.productoActual ? ` · hoy está en «${c.productoActual}»` : " · sin producto"}
        </p>
      </div>
      {enlazada ? (
        <span className="text-xs font-medium text-good">✓ Enlazada</span>
      ) : puedeArreglar ? (
        <Boton disabled={ocupado} onClick={enlazar}>
          {ocupado ? "Enlazando…" : "Es de este producto"}
        </Boton>
      ) : null}
    </div>
  );
}
