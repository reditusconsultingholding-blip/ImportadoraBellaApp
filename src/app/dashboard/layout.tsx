import { redirect } from "next/navigation";
import { getSession, usuarioConPermisos } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  canAccessPipeline,
  canManageConexiones,
  canManagePipeline,
  canManageUsers,
  canUseJarvis,
  canViewFinancials,
} from "@/lib/permissions";
import { pasosParaUsuario } from "@/lib/capacitacion-pasos";
import CapacitacionTour from "./capacitacion-tour";
import BurbujaAyuda from "./burbuja-ayuda";
import AsistenteArreglos from "./asistente-arreglos";
import PopupSeccion from "./popup-seccion";
import { Suspense } from "react";
import AvisoVersion from "./aviso-version";
import SelectorTema from "./selector-tema";
import Saludo from "./saludo";
import { versionDeLaApp } from "@/lib/version-app";
import LogoutButton from "./logout-button";
import LiveIndicator from "./live-indicator";
import ContadorDatos from "./contador-datos";
import LiveRefresher from "./live-refresher";
import RegistroBusquedas from "./registro-busquedas";
import SidebarNav from "./sidebar-nav";
import BarraLateral from "./barra-lateral";
import ArranqueDelDia from "./arranque-del-dia";
import FirmaDescifrada from "./firma-descifrada";
import NotificationsBell from "./notifications-bell";
import MobileNav from "./mobile-nav";
import AvisoLlamada from "./chat/aviso-llamada";
import AnunciosGlobales from "./anuncios-globales";

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const [org, me] = await Promise.all([
    db.organization.findUnique({ where: { id: session.organizationId } }),
    // Los permisos por persona —nómina y finanzas— se leen de la base y no del
    // JWT: la sesión dura 30 días, así que quitarle un acceso a alguien no
    // tendría efecto hasta que volviera a entrar. Es la misma lectura que ya
    // hizo getSession en este pedido: no cuesta otro viaje.
    usuarioConPermisos(session.userId),
  ]);

  const veCifras = canViewFinancials(me);

  // Qué le toca ver del recorrido se resuelve en el servidor, con el rol y el
  // permiso ya leídos de la base. Mandarle la lista entera al navegador para
  // filtrarla allá sería contarle a un editor qué hay en las pantallas que no
  // puede abrir.
  const pasosCapacitacion = pasosParaUsuario({
    rol: session.role,
    vePayroll: Boolean(me?.canViewPayroll),
    veCifras,
  });

  // El menú y la ficha del usuario se arman una sola vez y se usan en los dos
  // lados: la barra fija de escritorio y el cajón del teléfono. Duplicarlos
  // sería garantizar que en algún momento digan cosas distintas.
  // El nombre entero en una línea, no partido en dos.
  //
  // Antes decía "Importadora" chiquito arriba y "Bella" grande abajo, que se
  // lee como si la empresa se llamara Bella. Va con la misma tipografía del
  // acceso —Geist, semibold, con el espaciado ajustado— para que la marca se
  // vea igual antes y después de entrar.
  const brand = (
    <>
      {/* Plegada queda solo la pieza de la marca: una barra de 68 px sin nada
          arriba se lee como una columna de iconos sueltos, no como una app. */}
      <span className="hidden justify-center [.barra-lateral[data-plegada]_&]:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/iconos/marca-b.webp" alt="Importadora Bella" width={32} height={32} />
      </span>
      <span className="solo-abierta block">
        <span className="block text-[19px] font-semibold leading-tight tracking-tight text-white">
          Importadora Bella
        </span>
        <span className="mt-0.5 block text-[11px] leading-none">
          <FirmaDescifrada texto="by Reditus Developers" />
        </span>
      </span>
    </>
  );

  const nav = (
    <SidebarNav
      showUsuarios={canManageUsers(session.role)}
      showContenido={canAccessPipeline(session.role)}
      showRentabilidad={canManagePipeline(session.role) && veCifras}
      showReportes={canManagePipeline(session.role)}
      showLogistica={canAccessPipeline(session.role) && veCifras}
      showConexiones={canManageConexiones(session.role)}
      showJarvis={canUseJarvis(session.role)}
      showNomina={Boolean(me?.canViewPayroll)}
      showCeo={session.role === "OWNER" && veCifras}
    />
  );

  const account = (
    <div className="bloque-cuenta mt-auto border-t border-white/10 px-3 py-3">
      <div className="flex items-center gap-2.5 rounded px-2 py-1.5">
        {me?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={me.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
        ) : (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-green/20 text-[11px] font-semibold text-brand-green">
            {initials(session.name)}
          </span>
        )}
        <span className="solo-abierta min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-white">{session.name}</span>
          <span className="block truncate text-[11px] text-white/45">
            {org?.name ?? "Importadora Bella"}
          </span>
        </span>
        <span className="solo-abierta">
          <LogoutButton />
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background md:flex">
      {/* Escritorio: barra lateral fija. En el teléfono se oculta y su lugar lo
          toma el cajón de MobileNav. */}
      <BarraLateral>
        <div className="bloque-marca px-5 pt-5 pb-4">{brand}</div>
        {nav}
        {account}
      </BarraLateral>

      <MobileNav brand={brand}>
        {nav}
        {account}
      </MobileNav>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Van arriba de todo y en el layout porque tienen que verse desde
            cualquier pantalla: una llamada en curso o un anuncio nuevo no
            sirven de nada si solo aparecen dentro del chat. */}
        {/* La frase del día y la cuenta de 5 a 1, una vez por jornada. Va en
            el layout y no en el panel porque el equipo no siempre entra por
            ahí: quien abre un enlace directo al chat también empieza su día. */}
        <ArranqueDelDia nombre={session.name} />
        <AvisoLlamada />
        <AnunciosGlobales />
        <header className="sticky top-0 z-10 border-b border-border bg-background/85 backdrop-blur-sm">
          {/* Mismo ancho y mismo centrado que <main>, si no los iconos quedan
              pegados al borde del monitor y el contenido en otro lado: en una
              pantalla de 1920 estaban a 470 píxeles de distancia. */}
          <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between gap-3 px-4 md:px-8">
            {/* El saludo ocupa el hueco de la izquierda, que estaba vacio
                con todo lo demas apilado contra el borde derecho. */}
            <Saludo nombre={session.name} />
            <div className="flex items-center gap-3">
            {/* El recorrido va en el encabezado y no en el menú lateral porque
                es lo único que se puede necesitar estando en cualquier
                pantalla: desde acá se abre sin perder dónde estabas, y en el
                teléfono el menú está cerrado. */}
            {/* La clave depende de si ya la vio para que reiniciarla desde
                Usuarios tenga efecto sin recargar el navegador: sin esto el
                componente conserva su estado y el recorrido no se vuelve a
                abrir solo. */}
            <CapacitacionTour
              key={String(Boolean(me?.capacitacionVista))}
              pasos={pasosCapacitacion}
              yaVista={Boolean(me?.capacitacionVista)}
            />
            {/* Jarvis es una sola página que navega sin volver a pedir el
                JavaScript: una pestaña abierta desde el lunes sigue corriendo
                el código del lunes. El equipo la deja abierta todo el día. */}
            <AvisoVersion versionCargada={versionDeLaApp()} />
            {/* Claro / oscuro / el del sistema. Va acá porque es lo único que
                se puede necesitar desde cualquier pantalla y no pertenece a
                ninguna. */}
            <SelectorTema />
            <ContadorDatos />
            <LiveIndicator />
            <NotificationsBell />
            </div>
          </div>
        </header>
        <LiveRefresher />
        <RegistroBusquedas />
        {/* EL ANCHO DEL PANEL.
            //
            // Estaba en `max-w-[1200px]` SIN `mx-auto`: el contenido quedaba
            // clavado a la izquierda y en un monitor de 1920 sobraban 480
            // píxeles de negro a la derecha —un cuarto de la pantalla— mientras
            // la barra de arriba sí ocupaba todo el ancho. Esa mezcla es la que
            // se ve rota: no parece una decisión de diseño, parece que algo no
            // cargó.
            //
            // Ahora va centrado y hasta 1600, que es lo que usa de verdad una
            // pantalla grande. Se puede ensanchar sin miedo a los renglones
            // kilométricos porque los textos largos ya están acotados aparte
            // (EncabezadoSeccion los deja en max-w-2xl) y lo que ocupa el resto
            // son tablas y tarjetas, que agradecen el espacio. */}
        <main className="mx-auto w-full max-w-[1600px] px-4 py-6 md:px-8 md:py-8">{children}</main>
        {/* El asistente que guía a arreglar una cuenta caída o un producto
            «sin pauta», con su revisión programada a 15 o 30 minutos. En el
            layout para que la revisión corra en cualquier pantalla. */}
        <AsistenteArreglos puedeArreglar={canManageConexiones(session.role)} />
        {/* La burbuja de ayuda, en todas las pantallas: la capacitación sale
            sola una vez y las dudas que quedan se preguntan acá, con su video.
            Suspense porque lee la pestaña (?vista=) de la dirección. */}
        <Suspense fallback={null}>
          <BurbujaAyuda pasos={pasosCapacitacion} puedeJarvis={canUseJarvis(session.role)} />
          {/* La primera vez en cada sección, su video y cómo funciona. */}
          <PopupSeccion
            pasos={pasosCapacitacion}
            yaVista={Boolean(me?.capacitacionVista)}
            puedeJarvis={canUseJarvis(session.role)}
          />
        </Suspense>
      </div>
    </div>
  );
}
