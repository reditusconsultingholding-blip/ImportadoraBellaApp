"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CampanasDelAno } from "@/lib/ceo-campanas";
import BuscadorProducto from "../buscador-producto";
import CargandoConLogo from "../cargando-con-logo";

// El tablero "Campañas del año", como el que el dueño usaba en Looker Studio:
// KPIs, CPA por mes, gasto por mes, Meta contra TikTok, y las tablas por mes
// y por producto. Con los filtros de plataforma, centro de negocios y
// producto, y un rango de meses.

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const etiquetaMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

const usd0 = (n: number) => n.toLocaleString("es-EC", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number) => n.toLocaleString("es-EC");
const miles = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("es-EC", { maximumFractionDigits: 0 })} mil` : num(n));

/** `gastoWeb`: el gasto sin las cuentas que venden fuera de la tienda; es el del CPA real. */
type Suma = { gasto: number; conversiones: number; gastoWeb: number };
const cpa = (s: Suma) => (s.conversiones > 0 ? s.gasto / s.conversiones : null);

const GASTO = "var(--chart-1)";
const CPA_COLOR = "var(--chart-3)";
// El CPA real (contra los pedidos de la tienda) va en verde, el de plataforma
// en naranja: así se leen las dos líneas sin mirar la leyenda.
const CPA_REAL_COLOR = "var(--chart-1)";
const cpaReal = (gasto: number, pedidos: number | null) =>
  pedidos != null && pedidos > 0 ? gasto / pedidos : null;

// Meta y TikTok salían del MISMO color en el gráfico que las compara, así que
// la comparación no se leía: "el moradito qué es", preguntó Fabricio. Ahora
// cada plataforma tiene el suyo y se dice cuál es cuál debajo del gráfico.
const META_COLOR = "var(--chart-2)";
const TIKTOK_COLOR = "var(--chart-3)";
const colorDe = (nombre: string) => (nombre.startsWith("Meta") ? META_COLOR : TIKTOK_COLOR);

// El tooltip es lo que se mira al pasar el cursor, y estaba heredando el gris
// por defecto de la librería: sobre el fondo oscuro no se leía, y parecía que
// "no daba el valor". Se le pone el color del texto de la app y un realce en
// la columna, para que además se vea que el cursor está haciendo algo.
const CAJA_TOOLTIP = {
  background: "var(--surface)",
  border: "1px solid var(--border-strong)",
  borderRadius: 6,
  fontSize: 12,
  color: "var(--foreground)",
  boxShadow: "var(--shadow-pop)",
} as const;
const TEXTO_TOOLTIP = { color: "var(--foreground)" } as const;
const ETIQUETA_TOOLTIP = { color: "var(--muted)", fontSize: 11 } as const;
const REALCE = { fill: "var(--chart-grid)", fillOpacity: 0.55 } as const;

function Kpi({ label, valor, nota }: { label: string; valor: string; nota?: string }) {
  return (
    <div className="rounded border border-border bg-surface-2/50 px-4 py-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-1 break-all text-[20px] font-semibold tabular-nums leading-tight text-foreground xl:text-[24px]">{valor}</p>
      {nota && <p className="mt-1 text-[11px] text-muted">{nota}</p>}
    </div>
  );
}

function Caja({
  titulo,
  nota,
  children,
  className = "",
}: {
  titulo: string;
  /** De qué período es lo de adentro, cuando no es el mismo que el resto. */
  nota?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded border border-border bg-surface p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-foreground/90">{titulo}</h3>
        {nota && (
          <span className="rounded-full border border-accent/40 bg-good-bg px-2 py-0.5 text-[11px] font-medium text-accent-strong">
            {nota}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

const claseSelect =
  "rounded border border-border bg-surface px-3 py-2 text-xs text-foreground outline-none focus:border-accent";

export default function CampanasAno({
  periodo,
  rango,
  desde,
  hasta,
}: {
  /** Cómo se llama el período elegido arriba ("Hoy", "Este mes"…). */
  periodo: string;
  rango: string;
  desde: string;
  hasta: string;
}) {
  const [anio, setAnio] = useState(new Date().getUTCFullYear());
  const [datos, setDatos] = useState<CampanasDelAno | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [plataforma, setPlataforma] = useState<"" | "META" | "TIKTOK">("");
  const [centro, setCentro] = useState("");
  const [producto, setProducto] = useState("");
  const [desdeMes, setDesdeMes] = useState("");
  const [hastaMes, setHastaMes] = useState("");
  const [ordenProducto, setOrdenProducto] = useState<"gasto" | "conversiones" | "cpa" | "pedidos" | "cpaReal">("gasto");

  useEffect(() => {
    let vivo = true;
    fetch(`/api/ceo/campanas?anio=${anio}&rango=${rango}&desde=${desde}&hasta=${hasta}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`El servidor respondió ${r.status}`))))
      .then((d: CampanasDelAno) => {
        if (!vivo) return;
        setDatos(d);
        setError(null);
      })
      .catch((e) => vivo && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      vivo = false;
    };
    // El rango va en las dependencias: sin él, cambiar la fecha de arriba no
    // volvía a pedir nada y la tabla de CPA por producto se quedaba con lo de
    // antes — que es exactamente lo que se reportó.
  }, [anio, rango, desde, hasta]);

  const cuentaDe = useMemo(() => new Map((datos?.cuentas ?? []).map((c) => [c.id, c])), [datos]);
  const productoDe = useMemo(() => new Map((datos?.productos ?? []).map((p) => [p.id, p])), [datos]);
  const centros = useMemo(
    () =>
      [...new Set((datos?.cuentas ?? []).filter((c) => !plataforma || c.plataforma === plataforma).map((c) => c.centro))].sort(),
    [datos, plataforma],
  );
  const mesesDisponibles = useMemo(() => [...new Set((datos?.filas ?? []).map((f) => f.mes))].sort(), [datos]);

  // Las filas que pasan los filtros. Todo lo de abajo sale de acá.
  const filas = useMemo(() => {
    if (!datos) return [];
    return datos.filas.filter((f) => {
      if (plataforma && f.plataforma !== plataforma) return false;
      if (centro && cuentaDe.get(f.cuentaId)?.centro !== centro) return false;
      if (producto && f.productoId !== producto) return false;
      if (desdeMes && f.mes < desdeMes) return false;
      if (hastaMes && f.mes > hastaMes) return false;
      return true;
    });
  }, [datos, plataforma, centro, producto, desdeMes, hastaMes, cuentaDe]);

  /**
   * Las filas del PERÍODO elegido arriba, con los mismos filtros de
   * plataforma, centro y producto.
   *
   * `filas` es por mes y del año; esto es por día y del rango exacto. De acá
   * salen los KPI's, Meta contra TikTok y el CPA por producto — todo lo que
   * contesta "cómo viene esto AHORA". Los dos gráficos de línea y barras por
   * mes siguen saliendo de `filas`, porque su pregunta es la evolución del
   * año y recortarla al rango la vaciaría.
   */
  const delRango = useMemo(
    () =>
      (datos?.filasRango ?? []).filter((f) => {
        if (plataforma && f.plataforma !== plataforma) return false;
        if (centro && cuentaDe.get(f.cuentaId)?.centro !== centro) return false;
        if (producto && f.productoId !== producto) return false;
        return true;
      }),
    [datos, plataforma, centro, producto, cuentaDe],
  );

  // Los pedidos de Shopify no dicen de qué plataforma ni de qué cuenta
  // vinieron: con esos filtros puestos el CPA real no se puede calcular y se
  // muestra "—" con la razón, en vez de un número que mezcle cosas.
  const filtroDeCanal = Boolean(plataforma || centro);

  /** Pedidos reales del rango: los del producto elegido, o todos los de la tienda. */
  const pedidosDelRango = useMemo(() => {
    if (!datos || filtroDeCanal) return null;
    return (datos.pedidosRango ?? [])
      .filter((p) => !producto || p.productoId === producto)
      .reduce((s, p) => s + p.pedidos, 0);
  }, [datos, filtroDeCanal, producto]);

  /** Pedidos reales por mes, con los filtros de producto y meses. */
  const pedidosPorMes = useMemo(() => {
    const m = new Map<string, number>();
    if (!datos || filtroDeCanal) return m;
    for (const p of datos.pedidosMes ?? []) {
      if (producto && p.productoId !== producto) continue;
      if (desdeMes && p.mes < desdeMes) continue;
      if (hastaMes && p.mes > hastaMes) continue;
      m.set(p.mes, (m.get(p.mes) ?? 0) + p.pedidos);
    }
    return m;
  }, [datos, filtroDeCanal, producto, desdeMes, hastaMes]);

  /** Pedidos reales del rango por producto, para la tabla de abajo. */
  const pedidosPorProducto = useMemo(
    () => new Map((datos?.pedidosRango ?? []).filter((p) => p.productoId).map((p) => [p.productoId as string, p.pedidos])),
    [datos],
  );

  // LOS KPI's SON DEL RANGO, NO DEL AÑO.
  //
  // Mostraban el año entero con el selector de arriba diciendo otra cosa:
  // "gasto total $402.407" con "últimos 30 días" al lado. Fabricio: "esa parte
  // debe también actualizarse según la fecha de rango que coloque".
  const total = useMemo(
    () =>
      delRango.reduce(
        (s, f) => ({
          gasto: s.gasto + f.gasto,
          conversiones: s.conversiones + f.conversiones,
          gastoWeb: s.gastoWeb + (cuentaDe.get(f.cuentaId)?.fueraWeb ? 0 : f.gasto),
        }),
        { gasto: 0, conversiones: 0, gastoWeb: 0 },
      ),
    [delRango, cuentaDe],
  );

  /**
   * El total de la tabla por mes. Suma SUS PROPIAS FILAS.
   *
   * Tiene que ser distinto de `total` (que ahora es del rango) porque son dos
   * preguntas distintas en la misma pantalla: arriba, "cómo viene el período
   * elegido"; en esta tabla, "cuánto llevamos en el año, mes por mes".
   *
   * Se separó tarde y se notó feo: al pasar los KPI's al rango, esta fila se
   * quedó usando el mismo número. Con "Hoy" puesto, la tabla listaba los diez
   * meses del año y abajo decía Total 150 conversiones y 973,93 dólares —los
   * de hoy— debajo de filas que suman ochenta y cinco mil. Una fila de totales
   * que no suma lo que tiene encima no es un dato incompleto: es un dato que
   * contradice a la tabla, y obliga a desconfiar de las dos cosas.
   */
  const totalDeLosMeses = useMemo(
    () =>
      filas.reduce(
        (s, f) => ({
          gasto: s.gasto + f.gasto,
          conversiones: s.conversiones + f.conversiones,
          gastoWeb: s.gastoWeb + (cuentaDe.get(f.cuentaId)?.fueraWeb ? 0 : f.gasto),
        }),
        { gasto: 0, conversiones: 0, gastoWeb: 0 },
      ),
    [filas, cuentaDe],
  );

  const porMes = useMemo(() => {
    const m = new Map<string, Suma>();
    for (const f of filas) {
      const s = m.get(f.mes) ?? { gasto: 0, conversiones: 0, gastoWeb: 0 };
      s.gasto += f.gasto;
      s.conversiones += f.conversiones;
      if (!cuentaDe.get(f.cuentaId)?.fueraWeb) s.gastoWeb += f.gasto;
      m.set(f.mes, s);
    }
    return [...m.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([mes, s]) => {
        const pedidos = filtroDeCanal ? null : (pedidosPorMes.get(mes) ?? 0);
        return { mes, etiqueta: etiquetaMes(mes), ...s, cpa: cpa(s), pedidos, cpaReal: cpaReal(s.gastoWeb, pedidos) };
      });
  }, [filas, filtroDeCanal, pedidosPorMes, cuentaDe]);

  // También del rango. Y sin el año pegado al nombre: decía "Meta Ads 2026"
  // mientras el selector marcaba "mes pasado", que son dos cosas distintas.
  const porPlataforma = useMemo(() => {
    const m = new Map<string, Suma>();
    for (const f of delRango) {
      const s = m.get(f.plataforma) ?? { gasto: 0, conversiones: 0, gastoWeb: 0 };
      s.gasto += f.gasto;
      s.conversiones += f.conversiones;
      if (!cuentaDe.get(f.cuentaId)?.fueraWeb) s.gastoWeb += f.gasto;
      m.set(f.plataforma, s);
    }
    return (["META", "TIKTOK"] as const)
      .filter((p) => m.has(p))
      .map((p) => {
        const s = m.get(p)!;
        return { nombre: p === "META" ? "Meta Ads" : "TikTok", ...s, cpa: cpa(s) };
      });
  }, [delRango, cuentaDe]);

  // OJO: esta tabla NO sale de `filas` como el resto del tablero.
  //
  // Todo lo demás de esta pantalla es por mes y del año elegido — es la
  // pregunta que contesta, y así se queda. Pero el CPA por producto se mira
  // para decidir hoy, y mostraba el año entero mientras el selector de arriba
  // decía "Hoy". Fabricio: "si cambio la fecha, el CPA por producto sí se
  // debería actualizar; el gráfico de la izquierda obviamente que no".
  //
  // Así que sale de `filasRango`, que el servidor trae para el período exacto
  // —con granularidad de día, no de mes—. Los filtros de plataforma, centro y
  // producto se le aplican igual que a lo demás.
  const porProducto = useMemo(() => {
    const m = new Map<string, Suma>();
    for (const f of delRango) {
      const k = f.productoId ?? "__sin__";
      const s = m.get(k) ?? { gasto: 0, conversiones: 0, gastoWeb: 0 };
      s.gasto += f.gasto;
      s.conversiones += f.conversiones;
      if (!cuentaDe.get(f.cuentaId)?.fueraWeb) s.gastoWeb += f.gasto;
      m.set(k, s);
    }
    return [...m.entries()]
      .map(([id, s]) => {
        const p = productoDe.get(id);
        // Las campañas sin producto no tienen pedidos propios en la tienda.
        const pedidos = filtroDeCanal || id === "__sin__" ? null : (pedidosPorProducto.get(id) ?? 0);
        return {
          id,
          codigo: p?.codigo ?? "—",
          nombre: p?.nombre ?? "Campañas sin producto asignado",
          ...s,
          cpa: cpa(s),
          pedidos,
          cpaReal: cpaReal(s.gastoWeb, pedidos),
        };
      })
      .sort((a, b) =>
        ordenProducto === "cpa"
          ? (a.cpa ?? Infinity) - (b.cpa ?? Infinity)
          : ordenProducto === "cpaReal"
            ? (a.cpaReal ?? Infinity) - (b.cpaReal ?? Infinity)
            : ordenProducto === "pedidos"
              ? (b.pedidos ?? -1) - (a.pedidos ?? -1)
              : ordenProducto === "conversiones"
                ? b.conversiones - a.conversiones
                : b.gasto - a.gasto,
      );
  }, [delRango, productoDe, ordenProducto, filtroDeCanal, pedidosPorProducto, cuentaDe]);

  if (error) return <p className="rounded border border-critical bg-critical-bg px-4 py-3 text-sm text-critical">{error}</p>;
  // Esta pantalla cruza año y medio de campañas en el navegador y tarda
  // entre dos y cuatro segundos. Una línea de texto gris sobre el vacío se
  // leía como que se colgó; el círculo dice que está trabajando y por qué.
  if (!datos)
    return (
      <CargandoConLogo
        detalle="Estamos cruzando todas las campañas del período. La calidad pesa un poco."
        alto="min-h-[26rem]"
      />
    );

  const hayFiltro = Boolean(plataforma || centro || producto || desdeMes || hastaMes);
  const totalPedidosMeses = filtroDeCanal ? null : [...pedidosPorMes.values()].reduce((a, b) => a + b, 0);
  const sinCpaReal = "con filtro de plataforma o centro: Shopify no sabe de dónde vino cada pedido";
  const eje = { fontSize: 10, fill: "var(--muted)" };

  return (
    <div className="flex flex-col gap-4">
      {/* La barra de filtros, como la del Looker. */}
      <div className="flex flex-wrap items-center gap-2 rounded border border-border bg-surface px-4 py-3">
        <span className="mr-1 text-sm font-semibold text-foreground">Filtros</span>
        <select value={anio} onChange={(e) => setAnio(Number(e.target.value))} className={claseSelect} aria-label="Año">
          {(datos.aniosDisponibles.length ? datos.aniosDisponibles : [anio]).map((a) => (
            <option key={a} value={a}>
              Campañas {a}
            </option>
          ))}
        </select>
        <select
          value={plataforma}
          onChange={(e) => {
            setPlataforma(e.target.value as "" | "META" | "TIKTOK");
            setCentro("");
          }}
          className={claseSelect}
          aria-label="Plataforma"
        >
          <option value="">Todas las plataformas</option>
          <option value="META">Meta Ads</option>
          <option value="TIKTOK">TikTok</option>
        </select>
        <select value={centro} onChange={(e) => setCentro(e.target.value)} className={claseSelect} aria-label="Centro de negocios">
          <option value="">Todos los centros de negocios</option>
          {centros.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <BuscadorProducto
          opciones={datos.productos.map((p) => ({ id: p.id, nombre: p.nombre, codigo: p.codigo }))}
          valor={producto}
          onElegir={setProducto}
          vacio="Todos los productos"
          ariaLabel="Producto"
          className="min-w-[240px]"
        />
        <select value={desdeMes} onChange={(e) => setDesdeMes(e.target.value)} className={claseSelect} aria-label="Desde el mes">
          <option value="">Desde el primer mes</option>
          {mesesDisponibles.map((m) => (
            <option key={m} value={m}>
              desde {etiquetaMes(m)}
            </option>
          ))}
        </select>
        <select value={hastaMes} onChange={(e) => setHastaMes(e.target.value)} className={claseSelect} aria-label="Hasta el mes">
          <option value="">Hasta el último mes</option>
          {mesesDisponibles.map((m) => (
            <option key={m} value={m}>
              hasta {etiquetaMes(m)}
            </option>
          ))}
        </select>
        {hayFiltro && (
          <button
            type="button"
            onClick={() => {
              setPlataforma("");
              setCentro("");
              setProducto("");
              setDesdeMes("");
              setHastaMes("");
            }}
            className="text-xs text-muted underline hover:text-foreground"
          >
            Quitar filtros
          </button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <Caja titulo="KPI's">
          {/* Qué período están contando. Sin esto, un número grande sin fecha
              se lee como el total de todo, que es justo lo que pasaba. */}
          <p className="-mt-1 mb-2.5 text-[11px] text-muted">{periodo}</p>
          <div className="grid grid-cols-2 gap-3">
            <Kpi label="Gasto total" valor={usd0(total.gasto)} />
            <Kpi
              label="Lo que se atribuyen las plataformas"
              valor={pedidosDelRango ? `${Math.round((100 * total.conversiones) / pedidosDelRango)} %` : "—"}
              nota={pedidosDelRango ? "conversiones ÷ pedidos de la tienda" : undefined}
            />
            <Kpi label="CPA de plataforma" valor={usd2(cpa(total))} nota="gasto ÷ conversiones de Meta y TikTok" />
            <Kpi
              label="CPA real"
              valor={usd2(cpaReal(total.gastoWeb, pedidosDelRango))}
              nota={filtroDeCanal ? sinCpaReal : "gasto de las cuentas de la tienda ÷ sus pedidos"}
            />
            <Kpi label="Conversiones de plataforma" valor={num(total.conversiones)} nota="las que reportan Meta y TikTok" />
            <Kpi
              label="Pedidos en la tienda"
              valor={pedidosDelRango == null ? "—" : num(pedidosDelRango)}
              nota={pedidosDelRango == null ? sinCpaReal : "Shopify, mismo conteo que el Cuadre del Panel"}
            />
          </div>
        </Caja>

        <Caja titulo="CPA de plataforma y CPA real a lo largo del tiempo">
          <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={porMes} margin={{ top: 18, right: 18, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="etiqueta" tick={eje} axisLine={{ stroke: "var(--border)" }} tickLine={false} />
                <YAxis tick={eje} axisLine={false} tickLine={false} domain={[0, "auto"]} />
                <Tooltip
                  formatter={(v, n) => [usd2(Number(v)), n]}
                  contentStyle={CAJA_TOOLTIP}
                  itemStyle={TEXTO_TOOLTIP}
                  labelStyle={ETIQUETA_TOOLTIP}
                  cursor={REALCE}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="cpa" name="CPA de plataforma" stroke={CPA_COLOR} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false}>
                  <LabelList dataKey="cpa" position="top" formatter={(v: unknown) => usd2(Number(v))} style={{ fontSize: 10, fill: "var(--muted)" }} />
                </Line>
                {!filtroDeCanal && (
                  <Line type="monotone" dataKey="cpaReal" name="CPA real" stroke={CPA_REAL_COLOR} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false}>
                    <LabelList dataKey="cpaReal" position="bottom" formatter={(v: unknown) => usd2(Number(v))} style={{ fontSize: 10, fill: "var(--muted)" }} />
                  </Line>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[10px] text-muted">
            CPA de plataforma = gasto ÷ compras que reportan Meta y TikTok. CPA real = gasto ÷ pedidos que entraron a la
            tienda.{filtroDeCanal ? " El CPA real no se dibuja con filtro de plataforma o centro." : ""}
          </p>
        </Caja>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <Caja titulo="Meta contra TikTok">
          <p className="-mt-1 mb-2.5 text-[11px] text-muted">{periodo}</p>
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={porPlataforma} margin={{ top: 18, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="nombre" tick={eje} axisLine={{ stroke: "var(--border)" }} tickLine={false} />
                <YAxis tick={eje} axisLine={false} tickLine={false} tickFormatter={(v) => miles(Number(v))} />
                <Tooltip
                  formatter={(v, n) => [n === "Gasto total" ? usd0(Number(v)) : num(Number(v)), n]}
                  contentStyle={CAJA_TOOLTIP}
                  itemStyle={TEXTO_TOOLTIP}
                  labelStyle={ETIQUETA_TOOLTIP}
                  cursor={REALCE}
                />
                {/* Una barra por plataforma, cada una de su color. El
                    relleno se pone por celda y no por serie porque las dos
                    barras son la MISMA medida de dos plataformas distintas:
                    pintarlas iguales es lo que hacía que no se distinguieran. */}
                <Bar dataKey="gasto" name="Gasto total" isAnimationActive={false}>
                  {porPlataforma.map((d) => (
                    <Cell key={d.nombre} fill={colorDe(d.nombre)} />
                  ))}
                  <LabelList dataKey="gasto" position="insideTop" formatter={(v: unknown) => usd0(Number(v))} style={{ fontSize: 10, fill: "#fff" }} />
                </Bar>
                <Bar dataKey="conversiones" name="Conversiones" isAnimationActive={false}>
                  {porPlataforma.map((d) => (
                    <Cell key={d.nombre} fill={colorDe(d.nombre)} fillOpacity={0.55} />
                  ))}
                  <LabelList dataKey="conversiones" position="top" formatter={(v: unknown) => num(Number(v))} style={{ fontSize: 10, fill: "var(--muted)" }} />
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {/* Cuál color es cuál, y cuál barra es cuál.
              Reemplaza a la leyenda de la librería, que después de pintar por
              celda se quedó sin color y dibujaba cuadraditos negros sobre el
              fondo oscuro. Escrito así además dice algo que la leyenda no
              podía: que el color es la PLATAFORMA y el tono es la medida. */}
          <p className="mt-2 text-[11px] text-muted">
            Barra llena, el gasto. Barra clara, las conversiones.
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs">
            {porPlataforma.map((p) => (
              <p key={p.nombre} className="flex items-center gap-1.5 text-muted">
                <span
                  aria-hidden
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ background: colorDe(p.nombre) }}
                />
                {p.nombre}: <b className="text-foreground">CPA {usd2(p.cpa)}</b>
              </p>
            ))}
          </div>
        </Caja>

        <Caja titulo="Gasto total por año y mes">
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={porMes} margin={{ top: 22, right: 8, left: -4, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="etiqueta" tick={eje} axisLine={{ stroke: "var(--border)" }} tickLine={false} />
                <YAxis yAxisId="g" tick={eje} axisLine={false} tickLine={false} tickFormatter={(v) => miles(Number(v))} />
                <YAxis yAxisId="c" orientation="right" hide />
                <Tooltip
                  formatter={(v, n) => [n === "Gasto total" ? usd0(Number(v)) : n === "CPA" ? usd2(Number(v)) : num(Number(v)), n]}
                  contentStyle={CAJA_TOOLTIP}
                  itemStyle={TEXTO_TOOLTIP}
                  labelStyle={ETIQUETA_TOOLTIP}
                  cursor={REALCE}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="g" dataKey="gasto" name="Gasto total" fill={GASTO} isAnimationActive={false}>
                  <LabelList dataKey="gasto" position="insideTop" formatter={(v: unknown) => usd0(Number(v))} style={{ fontSize: 9, fill: "#fff" }} />
                  <LabelList
                    dataKey="conversiones"
                    position="top"
                    formatter={(v: unknown) => num(Number(v))}
                    style={{ fontSize: 9, fill: "var(--foreground)" }}
                  />
                </Bar>
                {/* El CPA estaba dibujado como etiqueta de una línea invisible,
                    "abajo" de un eje escondido: en los meses de CPA alto esa
                    etiqueta caía ENCIMA de la barra verde, en gris, y no se
                    leía. No se le cambió el color —taparía el problema y
                    seguiría pisando el número de adentro—: se sacó. El CPA de
                    cada mes ya está en su propio gráfico, acá arriba, y en la
                    tabla de abajo; acá era una tercera copia que además
                    estorbaba. Sigue estando en el tooltip al pasar el cursor. */}
                <Line
                  yAxisId="c"
                  type="monotone"
                  dataKey="cpa"
                  name="CPA"
                  stroke={CPA_COLOR}
                  strokeWidth={0}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                  // La línea existe solo para que el CPA salga en el tooltip; sin
                  // esto la leyenda anunciaba un "CPA" que no se dibuja en
                  // ningún lado.
                  legendType="none"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[10px] text-muted">
            Arriba de cada barra, las conversiones del mes; adentro, el gasto. El CPA de cada
            mes está en el gráfico de arriba y en la tabla, y aparece al pasar el cursor.
          </p>
        </Caja>
      </div>

      {/* Con el CPA de plataforma y el real, cada tabla tiene seis columnas: lado
          a lado solo caben en pantallas muy anchas. */}
      <div className="grid gap-4 2xl:grid-cols-2">
        <Caja titulo="Gasto total de todas las plataformas">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-accent/90 text-left text-[11px] font-semibold text-white [&>th]:text-white">
                  <th className="px-3 py-2">Año y mes</th>
                  <th className="px-3 py-2 text-right">Conversiones</th>
                  <th className="px-3 py-2 text-right">Pedidos tienda</th>
                  <th className="px-3 py-2 text-right">Gasto total</th>
                  <th className="px-3 py-2 text-right">CPA plataforma</th>
                  <th className="px-3 py-2 text-right">CPA real</th>
                </tr>
              </thead>
              <tbody>
                {porMes.map((m, i) => (
                  <tr key={m.mes} className={i % 2 ? "bg-surface-2/40" : ""}>
                    <td className="whitespace-nowrap px-3 py-1.5 text-foreground">{m.etiqueta}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{num(m.conversiones)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{m.pedidos == null ? "—" : num(m.pedidos)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{usd2(m.gasto)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{usd2(m.cpa)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{usd2(m.cpaReal)}</td>
                  </tr>
                ))}
                <tr className="border-t border-border font-semibold">
                  <td className="px-3 py-1.5">Total</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{num(totalDeLosMeses.conversiones)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{totalPedidosMeses == null ? "—" : num(totalPedidosMeses)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{usd2(totalDeLosMeses.gasto)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{usd2(cpa(totalDeLosMeses))}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{usd2(cpaReal(totalDeLosMeses.gastoWeb, totalPedidosMeses))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Caja>

        <Caja titulo="CPA por producto" nota={periodo}>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0">
                <tr className="bg-accent/90 text-left text-[11px] font-semibold text-white [&>th]:text-white">
                  <th className="px-3 py-2">ID</th>
                  <th className="px-3 py-2">Producto</th>
                  {(
                    [
                      ["conversiones", "Conversiones"],
                      ["pedidos", "Pedidos tienda"],
                      ["gasto", "Gasto total"],
                      ["cpa", "CPA plataforma"],
                      ["cpaReal", "CPA real"],
                    ] as const
                  ).map(([id, texto]) => (
                    <th key={id} className="px-3 py-2 text-right">
                      <button type="button" onClick={() => setOrdenProducto(id)} className="font-semibold hover:underline">
                        {texto}
                        {ordenProducto === id ? (id === "cpa" || id === "cpaReal" ? " ▲" : " ▼") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {porProducto.map((p, i) => (
                  <tr key={p.id} className={i % 2 ? "bg-surface-2/40" : ""}>
                    <td className="px-3 py-1.5 font-mono text-[11px] text-muted">{p.codigo}</td>
                    <td className="max-w-[240px] truncate px-3 py-1.5 text-foreground" title={p.nombre}>
                      {p.nombre}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{num(p.conversiones)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{p.pedidos == null ? "—" : num(p.pedidos)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{usd0(p.gasto)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{usd2(p.cpa)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{usd2(p.cpaReal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Caja>
      </div>

      <p className="text-[11px] leading-relaxed text-muted">
        Conversiones = las compras que reportan Meta y TikTok, igual que en Looker Studio; con ellas sale el CPA de plataforma.
        Pedidos tienda = los pedidos que entraron a Shopify; con ellos sale el CPA real. Los totales cuentan también testeos
        y complementos, igual que el Cuadre del Panel; por producto, solo los de ese producto. El gasto de las cuentas marcadas
        como venta fuera de la web (WhatsApp) no entra al CPA real, porque esas ventas no pasan por la tienda. Los datos de las plataformas
        se actualizan cada 2 minutos desde Windsor.
      </p>
    </div>
  );
}
