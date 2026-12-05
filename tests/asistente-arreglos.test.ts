import { test } from "node:test";
import assert from "node:assert/strict";
import { esAvisoDeUnaCuenta } from "../src/lib/plataformas-calladas";
import { matchProduct } from "../src/lib/integrations/windsor-sync";
import { codigosDeSku } from "../src/lib/product-code";

// 1-dic: una sola cuenta callada (CP5 Bellav, $25/día) pintaba «Meta no está
// cargando datos» arriba del panel mientras las otras catorce entraban bien.
test("el aviso de UNA cuenta no cuenta como plataforma caída", () => {
  assert.equal(
    esAvisoDeUnaCuenta(
      "1 cuenta dejó de entregar datos aunque venía gastando:  CP5 - Bellav Corp (sin datos desde 2026-11-26, 6 días). Windsor responde bien para las demás · 57 campañas",
    ),
    true,
  );
  assert.equal(esAvisoDeUnaCuenta("2 cuentas dejaron de entregar datos aunque venían gastando: …"), true);
  assert.equal(esAvisoDeUnaCuenta("1 cuenta gasta y no registra ninguna compra: …"), true);
  // La plataforma entera sí sigue avisando.
  assert.equal(
    esAvisoDeUnaCuenta("Windsor no devolvió ninguna fila para facebook, ni siquiera la lista de cuentas"),
    false,
  );
  assert.equal(esAvisoDeUnaCuenta(null), false);
});

// 27-nov: «172740/KIT PUFFY PAINT/…» creó una ficha aparte de
// «172740 - KIT DE PINTURA PUFFY» (SKU 172740) y el producto salió sin pauta.
test("el número de la campaña enlaza con el SKU de Dropi", () => {
  const productos = [
    { id: "puffy", code: "172740-KIT-DE-PINTURA-PU", name: "172740 - KIT DE PINTURA PUFFY", sku: "172740" },
    { id: "otro", code: "196681", name: "CREMA ANTICASPA", sku: "196681" },
  ];
  assert.equal(matchProduct("172740/KIT PUFFY PAINT/ CBO/TEST/ 27.11.26", productos), "puffy");
  // El código de la ficha sigue ganándole al SKU.
  assert.equal(matchProduct("196681/CREMA ANTICASPA/ABO/14-10", productos), "otro");
});

// 4-dic: el catálogo cambió el SKU a «172740-NINO» (el de la variante) y la
// ficha repetida volvió a nacer.
test("el SKU de variante de Dropi sigue respondiendo a su número", () => {
  const productos = [
    { id: "puffy", code: "172740-KIT-DE-PINTURA-PU", name: "172740 - KIT DE PINTURA PUFFY", sku: "172740-NINO" },
    { id: "faja", code: "156951", name: "FAJA LIPO 360", sku: "-6" },
  ];
  assert.equal(matchProduct("172740/KIT PUFFY PAINT/ CBO/TEST/ 27.11.26", productos), "puffy");
  assert.deepEqual(codigosDeSku("172740-NINO"), ["172740-NINO", "172740"]);
  assert.deepEqual(codigosDeSku("-6"), ["-6"]);
  assert.deepEqual(codigosDeSku("Body_Compre_colom123456-0"), ["Body_Compre_colom123456-0"]);
  assert.deepEqual(codigosDeSku(null), []);
});
