# PaginaQR / Junior Eventos — Contexto del proyecto

> Documento de referencia para continuar el desarrollo en cualquier chat/sesión.
> Última actualización: **29 diciembre 2026** — Ya se hicieron todas las recepciones 2026 y la página pública quedó **pausada** ("Página no disponible. Hasta próximo aviso.") y el panel, **cerrado**. Ver **Sesión 29 dic**.
> **Para retomar en un chat nuevo:** "leé `docs/CONTEXTO.md` y seguimos con lo pendiente" → ir a **Sesión 29 dic** → "Antes de reactivar".

## Sesión 29 dic — página pausada hasta próximo aviso

Ya se hicieron **todas** las recepciones, Pinaroli incluida (en la base figura "pausado", que en la portada se lee POSTERGADA).

### Qué hace
Dos llaves en `app_branding`, en la base:
- **`pagina_pausada`**: todas las páginas públicas (`/`, `/fiesta/*`, `/comprar/*`, `/compra/*`, `/mis-entradas`, `/entrega/*`) muestran solo el aviso, y `POST /api/checkout` responde 503 sin crear nada.
- **`panel_cerrado`** (solo vale con la página pausada): `/staff`, `/admin`, `/oficina`, `/scanner` y `/puerta` muestran el mismo aviso. No entra nadie, ni con el PIN correcto ni con una sesión abierta. Al reactivar la página, el panel se abre solo.

Siguen andando los avisos de Mercado Pago y Talo: un pago tardío queda registrado.

### Cómo se abre y se cierra
**Decisión del usuario: solo él, o Claude cuando él lo pide, reactiva la página y abre el panel.** No agregar un botón ni una ruta para esto sin que lo pida.
- Pidiéndoselo a Claude ("reactivá la página", "abrí el panel", "cerrá el panel"): con el conector de Supabase, en el proyecto `junior-eventos`.
- A mano: supabase.com → `junior-eventos` → Table Editor → `app_branding`.

```sql
UPDATE app_branding SET panel_cerrado = false WHERE id = 'default';  -- abrir el panel (la página sigue pausada)
UPDATE app_branding SET panel_cerrado = true WHERE id = 'default';   -- cerrar el panel
UPDATE app_branding SET pagina_pausada = false WHERE id = 'default'; -- reactivar todo (true = pausar)
UPDATE app_branding SET pausa_mensaje = 'Volvemos en marzo.' WHERE id = 'default'; -- otro texto (vacío = "Hasta próximo aviso.")
```
Se ve en el momento, sin volver a publicar (cerrar el panel puede tardar unos segundos). **Con el panel abierto entra cualquiera que sepa un PIN**: si tiene que entrar solo el usuario, que cambie los dos PIN (Panel → Seguridad).

### Cómo está hecho
- Columnas `app_branding.pagina_pausada`, `pausa_mensaje` y `panel_cerrado` (`supabase/migrations/2026_12_pausa_pagina.sql` y `2026_12_panel_cerrado.sql`). `getPausa()` solo lee; si faltan las columnas o falla la consulta, la página se considera abierta.
- Las páginas públicas pasaron a `app/(publico)/` (las direcciones no cambian) y el aviso lo pone `app/(publico)/layout.tsx`. La portada y la fiesta además cortan con `return null`: si no, Next manda igual los datos escondidos en el código. **Una página pública nueva va en esa carpeta**, y si carga datos necesita el mismo corte.
- El cierre del panel se corta en el servidor: `lib/auth/panel.ts`, usado por `sesionCon`, `/api/auth/check` y `/api/auth/pin`. `components/auth/SoloPanelAbierto.tsx` pone el aviso en los layouts del equipo.
- Probarla sin tocar la base real: `PAGINA_PAUSADA=1` y `PANEL_CERRADO=1` antes de `npm run sandbox`. Tests: `tests/pausa.test.ts`.

### Antes de reactivar
Las 9 fiestas 2026 siguen publicadas y vuelven a aparecer tal cual. Conviene cerrarlas (Panel → Resumen → Cerrar fiesta) y cargar las nuevas.

## Sesión 21 dic — caja de oficina ("no hay más entradas físicas")

### Qué hace
- **Cajas** (`/oficina` o Panel → Oficina): cada persona abre la suya con su nombre y para qué es (entregar / vender / las dos). Varias a la vez; no dos abiertas con el mismo nombre. Al cerrar muestra el total a rendir. Una de otro día hay que cerrarla para seguir.
- **Las 8 del contrato:** 1 Egresado VIP + 1 o 2 Acompañante + el resto Mesa de egresados (6 o 5), sin cargo. Un botón las carga según los acompañantes. La mesa adicional va como Bonificada (50%) o Anticipada.
- **Entrega a alumno (contrato):** Egresado VIP, Acompañante, Mesa de egresados, Bonificada y Anticipada, hasta 10 de cada una; en cada tipo "Corresponde, sin cargo" o "Se cobra" con precio editable (vienen puestos: sin cargo, $5.000 y $10.000). **Venta de anticipada:** aparte, con comprador y precio.
- **Talonario:** cada tipo tiene su numeración por fiesta. El número lo escribe quien atiende, después se sugiere el siguiente y siempre se puede cambiar. Repetido: avisa a quién se le dio. Se puede corregir después (queda en Actividad; el QR no cambia).
- **Un solo QR por persona** → `/entrega/<id>`: el PDF baja solo (una vez por celular; en iPhone hay que aceptar) y se abre sin internet. También "Descargar PDF" desde la oficina, WhatsApp y copiar link.
- **Historial** por día y por caja, con buscador, anular (la plata se resta de la caja que la devuelve, en el día en que se devuelve) y corregir número. Los nombres van siempre en mayúsculas.
- **No ocupan el cupo online** ni se suman a lo recaudado en la web: en Resumen van aparte. En la puerta se leen igual que siempre y muestran el tipo y el número.
- **PIN de oficina** (Panel → Seguridad → Caja de oficina): solo abre la oficina.

### Cómo está hecho
- Reglas en la base (`supabase/migrations/2026_12_oficina.sql`): tabla `cajas`; `ordenes.origen/entrega_id/caja_id`; `tickets.talonario/anulada_caja_id`; índice único fiesta + tipo + número (entradas no anuladas); funciones `emitir_entrega_oficina` (todo o nada, un doble clic no duplica), `corregir_talonario` y `estado_oficina` (lo que se consulta cada 3 s).
- Una entrega = una compra por tipo unidas por `entrega_id`, sin `tipo_entrada_id`. Una entrada es de oficina si tiene `talonario`.
- Código: `lib/entradas/oficina.ts` (reglas y totales), `lib/{mock,supabase}/oficina.ts`, `components/oficina/*`, `components/entrega/*`, `components/entradas/EntradaOficinaCard.tsx`, `lib/pdf/ticket.ts` (`paginaOficina`). Encabezados livianos de los flyers en `public/flyers/encabezado/`.
- **Sandbox:** `npm run sandbox` → todo en memoria, sin tocar la base real; el QR usa la IP de la PC para probar con un celular en la misma WiFi. PIN 1234.

### Cómo quedó (publicado)
- **Base real `junior-eventos`:** migración `2026_12_oficina.sql` aplicada el 21 dic. Las 9 fiestas, 476 compras, 554 entradas y los PIN quedaron idénticos (se comparó una huella antes y después). La clave pública no puede leer `cajas` ni llamar a las funciones nuevas.
- **Publicado en dos tandas** (merge a `main` desde la rama `entradas-oficina`): la caja completa (`83d973b`) y Egresado VIP + Acompañante + botón de las 8 (`a89015d`, sin cambios en la base). Después de cada una, los precios y cupos de las 9 fiestas en la web quedaron iguales y sin PIN la oficina responde "No autorizado".
- **Etiquetas y colores del troquel:** Egresado VIP blanco, Acompañante rosa, Mesa de egresados celeste, Bonificada lila, Anticipada dorado. Sin verde, amarillo ni rojo: en el scanner son válida, ya ingresó y anulada.

### Qué se probó
- `npm test` 208/208, lint, tipos y compilación. SQL en un Postgres descartable: número repetido, dos cajas a la vez, doble clic, caja cerrada o de otro día, anular y reusar, corregir, dos celulares escaneando la misma (entra una sola).
- Sandbox: tres cajas a la vez generaron 120 entradas con 24 choques de número y ninguna repetida. Los QR se leyeron **desde el PDF descargado** y cada uno entró una sola vez.
- Scanner con cámara simulada: verde "¡Entrada válida!", amarillo "Ya ingresó" con la hora y rojo "Entrada anulada".
- El usuario descargó el PDF escaneando el QR y anduvo.

### Aprendido
- En Windows con Node 24, `npm run build` falla en `/opengraph-image` ("Invalid URL", dentro de `@vercel/og`). Pasa también con el `main` anterior; en Vercel (Linux) no.
- El conector de Supabase de Claude solo veía **ArguelloApp** (no se toca); desde el 29 dic ve `junior-eventos`. El SQL se corrió desde el navegador de la app, con la sesión del usuario en supabase.com: el editor no acepta pegar con el teclado, se carga el texto y se compara su huella antes de correrlo.
- En esta PC ya están Git, Node 24 y Python, y `git push` funciona (sesión de `lovera2025`). No está `gh`: se publica con merge a `main` y push.
- El sandbox modifica `tsconfig.json` solo: `git checkout -- tsconfig.json` antes de commitear.

### Qué falta
1. **Prueba corta en la página real, antes de atender (usuario):** abrir una caja, tocar "Contrato completo", generar, bajar el PDF en un Android y un iPhone, abrirlo en modo avión y pasar una por el scanner con la **cámara de un celular real** (verde y después amarillo). Una que ya dio verde no se puede anular.
2. **Numeración:** en la primera entrega de cada tipo se escribe el número inicial; después sigue sola. Sin talonario físico se puede arrancar en 1.
3. Si atiende otra persona: crear su PIN en Panel → Seguridad → Caja de oficina (no dar el del organizador).
4. Avisar a las familias que no reenvíen el PDF de más: entra el primero que llega.
5. Si reponen las entradas físicas, decidir cómo conviven los números con los que ya se dieron con QR.

## Sesión 29 nov — "que el scanner no se trabe y sea rápido con fila"

### Diagnóstico
- Las funciones de Vercel corrían en **Washington (iad1)** y la base está en **São Paulo**: `/api/eventos` tardaba ~1,1 s y cada escaneo hacía ~5 viajes a la base (~1 s) + 4 s de pantalla verde.
- El scanner **recordaba la última fiesta**: el 7/12 habría abierto en La Rotonda (6/12) y todas las entradas daban "Es de otra fiesta". El 12/12 y el 19/12 hay dos fiestas el mismo día en predios distintos.
- Un error de red sacaba la cámara y obligaba a recargar; `fetch` sin tiempo máximo (se congelaba con señal colgada); un corte de la base mostraba **"QR no reconocido" a una entrada buena** y, al leer los PIN, **sacaba al de la puerta al login** (caía a la revisión 0 del env, y el chequeo de cada 30 s borraba la cookie). Pantalla apagada → cámara negra; sin sonido en iPhone; el mismo QR frente a la cámara daba un falso "Ya ingresó".

### Hecho
- **`vercel.json` con `regions: ["gru1"]`** (Hobby permite una región). Todo el sitio va más rápido (compra, consultas de pago, scanner).
- **Función SQL `verificar_entrada(p_ticket, p_evento, p_manual)`** (`supabase/migrations/2026_12_puerta.sql`, **ya aplicada en la base real**): marca atómica solo si es de esa fiesta, no usada y no anulada; devuelve estado + entrada + fiesta/fecha/**predio** + modo de pago + hora del servidor; anota "Ingreso"/"Ingreso manual" en Actividad. Solo `service_role` (la clave pública no la puede llamar). `verifyTicket` la usa y, si faltara, cae al camino viejo. Probada en la base real con datos inventados dentro de un bloque que se deshace: todos los casos bien y conteos idénticos antes/después (9 fiestas, 134 compras, 149 entradas, 1 usada, 258 actividad).
- **Errores ≠ respuestas**: un corte de la base responde 503 → el scanner muestra **"Sin señal — la entrada NO se marcó"** (gris), nunca "no reconocido" ni "ya ingresó". `getTicket` y `getEventosAdmin` ya no se tragan errores.
- **PIN en memoria 60 s** (`lib/auth/pins.ts`): si la base falla vale la última lectura buena; sin ninguna → 503, no "sesión vencida". `PinGate` solo manda al login si el servidor contesta "sin sesión" (nunca por un corte). **La sesión se renueva sola** (`/api/auth/check`, cada 30 s mientras el panel o el scanner están abiertos): ya no se vence en plena fiesta.
- **Scanner nuevo** (`components/scanner/QRScanner.tsx`, reglas en `lib/puerta.ts`):
  - Abre en la **fiesta de hoy** (todo el día de la fiesta y la madrugada siguiente); si hay una en curso gana esa; si hay **dos hoy** pregunta "¿En qué fiesta estás?" con el predio. Arriba "HOY · predio" (verde) o "NO ES HOY" (amarillo). En el selector: hoy, próximas y las que pasaron al final.
  - Lector: solo QR, lector nativo del celular si existe, 20 fps, 1280×720, sin imagen espejada.
  - 5 s máximo por intento + 1 reintento; si la respuesta se perdió pero la entrada se marcó, da **verde** (no un falso amarillo). Verde vuelve sola a los **2 s**; el mismo QR no se relee por 6 s.
  - "Ya ingresó" muestra hora y **"hace X min"** (con la hora del servidor). "Otra fiesta" muestra nombre, fecha y predio y **no la gasta**.
  - Pantalla siempre encendida (Wake Lock), cámara que se reinicia sola al volver, sonido con el primer toque (iPhone).
  - **Buscar por DNI o nombre** (`GET /api/puerta/buscar`): DNI exacto (6+ números) o nombre sin tildes (3+ letras, todas las palabras); solo entradas **pagadas de esa fiesta**; nada de montos; "Marcar ingreso" usa la misma verificación.
- QR del comprador con margen blanco 2 y aviso "brillo al máximo".
- Tests: `tests/puerta.test.ts` (casos de la puerta, base simulada, PIN, sesión) y `tests/puerta-scanner.test.ts` (fiesta de hoy, días seguidos, dos el mismo día, búsqueda). `npm test` 167/167, lint, tipos y build OK.
- **Segunda tanda (pedido del usuario: "que el scanner me deje elegir la fiesta", "un solo link", "cambiar solo el PIN de puerta")**, commit `e89dd15`:
  - Scanner: si la fiesta guardada en el celular no es de hoy, **pregunta "¿Qué fiesta vas a escanear?"** (hoy arriba en dorado, próximas, ya pasaron). Arriba, tarjeta grande **"Estás escaneando"** con flyer, nombre, HOY/NO ES HOY, hora y predio, y botón **Cambiar** (el contador de ingresos vuelve a 0 por fiesta). `elegirFiesta` ahora devuelve la guardada de hoy o `null` (preguntar).
  - **Un solo link para la puerta: `/puerta`** (abre el scanner; sin sesión pide el PIN). Está en **Panel → Seguridad → Puerta** con "Mandar por WhatsApp" (mensaje con cómo instalar la app y "cada noche elegí la fiesta") y "Copiar link". El PIN nunca va en el link. Con PIN de puerta, `/staff` entra directo al scanner (la app instalada abre en `/staff`); la flecha del scanner lleva a `/staff?menu=1` para poder cerrar sesión.
  - **Sesión de puerta de 30 días** (se renueva sola cada 4 h de uso); organizador 12 h.
  - **Cambiar solo el PIN de puerta** (Seguridad → Puerta): pide el PIN de organizador; columna nueva `app_pins.scanner_revision` (`supabase/migrations/2026_12_pin_puerta.sql`, **falta aplicarla en la base real antes de publicar**). La sesión de puerta se compara con `scanner_revision` y la del organizador con `pin_revision`: cambiar solo el de puerta cierra los celulares de la puerta y el organizador sigue. "Cambiar los dos PIN" sube las dos. La lectura usa `select("*")` y `scanner_revision ?? pin_revision` (anda aunque falte la columna).
  - Tarjeta **"Scanner de la puerta · Junior Eventos"** en Seguridad con botones "Copiar link de la puerta" y "Enviar por WhatsApp" (sin la dirección a la vista; usa `NEXT_PUBLIC_APP_URL` si no es de la compu). Errores al guardar PIN sin texto técnico.
  - **Linterna** en el scanner: botón que aparece solo si el celular deja prender el flash desde la web (Android con Chrome; en iPhone no se puede). Se prende sobre la misma cámara sin cambiar la resolución.
  - Tests: `tests/pin-puerta.test.ts`. `npm test` 170/170, lint, tipos y build OK. Probado en el navegador con base en memoria: `/puerta` → PIN de puerta → "¿Qué fiesta…?" → tarjeta grande → Cambiar (ACTUAL y volver) → `/staff` va directo al scanner; Seguridad → Puerta → cambiar solo el PIN: el organizador sigue adentro, el PIN viejo de puerta da 401 y el nuevo entra.
- Probado en el navegador con base en memoria a 375 px: compra → pago simulado → QR; selector de dos fiestas; HOY; búsqueda por DNI y por nombre sin tildes; Marcar ingreso (verde 2 s, contador); "Sin señal"; respuesta perdida → verde; con **PIN de puerta**: panel, compras, pagos, Excel y cambiar PIN → "No autorizado", solo ve Scanner. **La cámara no se pudo probar** (el navegador integrado no tiene).

### Datos cambiados en la base real (29 nov, pedido del jefe)
- **Anticipada ($10.000) se corta por semana, el lunes a las 23:59 de la semana de cada fiesta**, y a esa misma hora abre sola la General: Pinaroli, La Rotonda y Güemes → lun 30/11; Gregoria Morales y Buena Vista → lun 7/12; Torrent, Sagrado Corazón y Puerto Viejo → lun 14/12; Mariano Loza → lun 21/12. La General se sigue vendiendo hasta las 00:00 del día de la fiesta (sin cambios).
- **General a $15.000** en las 9 fiestas (antes $18.000; no había ninguna vendida). Se ve en la web recién cuando abre.

### Aprendido
- `supabase-js` (postgrest) **reintenta solo** los GET ante 503/520 (1 s, 2 s, 4 s): en tests usar 500 para simular fallas.
- En Node 20 (la PC) `supabase-js` pide `WebSocket` al crearse: en tests se simula; Vercel usa Node 24.
- Las herramientas de edición convierten `̀` en el carácter real: para rangos Unicode en regex usar `String.fromCharCode`.
- Los ids de las fiestas son texto (`rec-pinaroli`), no UUID.

### Cómo se usa (para el jefe y la puerta)
- **App "JE Staff"**: junioreventos.vercel.app/staff → Android: menú ⋮ → "Instalar app"; iPhone (Safari): Compartir → "Agregar a inicio".
- **PIN de puerta** = solo scanner (+ búsqueda por DNI de esa fiesta). **PIN del organizador** = panel + scanner: no darlo en la puerta.
- **Link de la puerta**: Panel → Seguridad → Puerta → "Mandar por WhatsApp" (una sola vez; sirve para todas las fiestas). El PIN de puerta se dice aparte. Queda adentro 30 días.
- **Cambiar solo el PIN de puerta**: Panel → Seguridad → Puerta → "Cambiar solo el PIN de puerta". Cierra los celulares de la puerta (el organizador sigue): avisarles el PIN nuevo a mano.
- **Cambiar los dos PIN**: Seguridad → "Cambiar los dos PIN". Cierra la sesión en **todos** los celulares: no hacerlo en plena fiesta.

### Qué falta
1. ~~Publicar~~ ✅ **Publicado el 29 nov** (PR `lovera2025/paginaQR#4`, merge `f7d69b2`): región `gru1` confirmada, `/api/eventos` 0,40 s (antes 1,1 s), `/puerta` redirige al scanner, rutas de puerta y PIN dan 401 sin sesión, sin errores en Vercel. Migraciones `2026_12_puerta.sql` y `2026_12_pin_puerta.sql` aplicadas en la base real.
2. **Prueba con la cámara en celulares reales (usuario)**, sin cambiar nada: instalar JE Staff en un Android y un iPhone, entrar con el PIN de puerta, elegir Pinaroli, escanear la entrada de prueba del jefe que **ya está usada** (tiene que dar amarillo con "hace X días") y un QR cualquiera (gris); probar "Buscar por DNI" sin marcar; apagar y prender la pantalla (la cámara tiene que volver sola). En iPhone ver si pide permiso de cámara cada vez que se abre la app instalada.
3. Decidir qué hacer con la **entrada de Pinaroli marcada como usada** (compra real de MP del 10 nov, Anticipada, escaneada en la prueba del lanzamiento): si es de alguien que va a ir, en la puerta le daría "Ya ingresó".
4. Lo pendiente de la sesión 18 nov (transferencia real chica del jefe, WhatsApp de contacto, plan de Vercel).

## Sesión 18 nov — "algunos pagan y no les aparece el PDF"

### Diagnóstico (datos reales, solo lectura)
- Desde el 16 nov: 36 compras por transferencia (Talo). **22 aprobadas solas** ($370.000) y **14 "Sin pagar"** ($310.000). Se consultó a Talo cada una de las 14: **todas PENDING sin ninguna transferencia** (abandonadas). No había plata perdida ni nada para conciliar; sus alias vencían en Talo a los **5 días** (21–23 nov).
- Los que "pagaron y no vieron el QR" estaban entre las aprobadas: la plata entró y las entradas se emitieron, pero no llegaron a verlas o a bajar el PDF (cerraron la página al ir a la app del banco, o abrieron desde el navegador de **Instagram/TikTok**, donde el botón de descarga no hace nada). El jefe se las mandaba a mano.
- Riesgos encontrados en el código (arreglados): al recargar la pantalla de pago se generaba **otro alias** de Talo y se olvidaba el anterior; la pantalla dejaba de consultar a los ~6 min; "Mis entradas" solo guardaba compras ya aprobadas; transferencias de menos (UNDERPAID) no se veían; recargar pasados 10 min decía "Se terminó el tiempo, no se cobró nada" aunque hubiera transferido.

### Hecho
- **DNI + fecha de nacimiento obligatorios en la compra** (`lib/entradas/identidad.ts`, `CompraEntradas.tsx`, validado en `/api/checkout`). El DNI se ve en Compras y en el Excel; la fecha no se muestra en ningún lado (ni viaja al navegador: `lib/entradas/publica.ts`).
- **Recuperar mis entradas** (`/mis-entradas`, `POST /api/recuperar`): DNI + fecha de nacimiento → muestra sus compras. Las sin pagar se consultan antes en Talo (si la plata llegó se aprueban en el momento). Nunca muestra un QR sin pago confirmado. Tope: 8 intentos por DNI cada 30 min **guardado en la base** (tabla `recuperar_intentos`, cuentan también los aciertos) + 15 por IP. Cada recuperación queda en Actividad con la IP parcial. Decisión del usuario: **sin mail**; las compras anteriores al DNI las resuelve el jefe con **"Copiar link de las entradas"** en Compras.
- **Talo nunca pierde un pago** (`lib/talo/payments.ts`): antes de generar otro alias revisa todos los de la compra (`ordenes.pagos_talo`, se agregan con la función SQL atómica `agregar_pago_talo`); si alguno se pagó, aprueba; UNDERPAID guarda `monto_recibido` y muestra "Recibimos $X de $Y"; solo con EXPIRED genera uno nuevo. El sync, "Revisar pago", "Revisar todas" y Recuperar consultan todos los ids.
- **Pago doble** (`problema = 'pago_doble'`): si una compra ya paga recibe otro pago (otra transferencia o también MP) queda marcada "PAGÓ DOS VECES · DEVOLVER UNO", aviso en Actividad y botón "Ya le devolví el pago de más".
- **Pantallas**: pago y éxito consultan sin tope (3 s y después 15 s) y al volver a la pestaña; botón "Ya transferí, revisar ahora", código de compra y "Copiar link"; la compra se guarda en el dispositivo apenas se muestra el alias; aviso para el navegador de Instagram/TikTok con "Abrir en Chrome"/"Copiar link"; "¿No se descarga? Abrilo en pantalla" (`?ver=1`). Un error pasajero de la base ya no corta la consulta.
- **Panel**: "Revisar todas las sin pagar" (y solo al abrir Compras, últimas 48 h), chip "TRANSFIRIÓ DE MENOS", Actividad anota los avisos automáticos de Talo (para saber que llegan) con la parte única del id.
- Entradas sin duplicar si se pierde la respuesta al emitir (índice único `tickets(orden_id, numero_entrada)`); cerrar una fiesta no esconde las transferencias de menos.
- Migración `supabase/migrations/2026_11_talo_pagos_y_dni.sql`. Tests: `tests/talo-recuperar.test.ts` (Talo simulado). `npm test` 141/141, lint y build OK. Probado en el navegador con base en memoria (sin tocar la real): compra con DNI → pago simulado → borrar el navegador → Recuperar con DNI + fecha → Ver QR/PDF; aviso de Instagram a 375 px.
- Revisión independiente (6 agentes) → 17 hallazgos confirmados, todos arreglados.

### Aprendido
- Los ids de Talo son `VAR-<cuenta>-<pago>`: los primeros 12 caracteres son iguales para todos (por eso Actividad decía siempre "VAR-c43bb66c").
- Un pago de Talo vence a los **5 días** (no a los 10 min de nuestra reserva).
- Para probar con la base en memoria sin tocar la real: variables de Supabase **vacías** (no borradas) al lanzar Next; con `set X=` de cmd se borran y Next vuelve a leer `.env.local`.
- No hay credenciales de **sandbox de Talo** (el usuario no tiene): lo de Talo se probó con un Talo simulado en los tests.

### Qué falta
1. **Transferencia real chica del jefe** después de publicar: ver en Actividad "Aviso automático de Talo … transferencia recibida" con la pantalla cerrada (confirma que el aviso llega).
2. Riesgo aceptado: DNI + fecha de nacimiento no son secretos entre compañeros. Si aparece un caso de "me sacaron la entrada", sumar un tercer dato (por ejemplo, últimos números del celular).
3. Opcional: prender Mercado Pago como segunda opción (Pagos → Activar cobros).
4. Lo pendiente de la sesión 10 nov que siga abierto (WhatsApp de contacto, plan de Vercel).

## Sesión 10 nov (lanzamiento) — panel para el jefe y publicación

### Hecho
- **Publicado:** PR `lovera2025/paginaQR#1` mergeado a `main`; Vercel despliega solo. Dirección **https://junioreventos.vercel.app** (también `junior-eventos.vercel.app` y la vieja `jreventos-entradas.vercel.app`). Variables de producción cargadas (Supabase `junior-eventos`, `AUTH_SECRET`, `APP_MODE=production`, `NEXT_PUBLIC_APP_URL`); se quitaron las de Resend. Detalle en `docs/VERCEL-DEPLOY.md`.
- **Hosting (decisión del usuario, 10 nov):** Vercel gratis, sabiendo que el plan Hobby es para uso no comercial (riesgo: que pidan pasar a Pro, US$ 20/mes, o pausen). Netlify gratis se descartó: tope de 300 créditos/mes y pausa la web al gastarlos. Dominio `.com.ar` descartado por ahora (requiere clave fiscal en nic.ar); `junioreventos.com.ar`, `junior-eventos.com.ar` y `junioreventos.com` estaban libres.
- **Etapas de venta** (Resumen): Anticipada / General / VIP con estado, precio y vendidas; botones Cambiar precio, Abrir venta ahora, Cerrar venta ahora, Volver a vender y poner fecha de apertura; casilla **Aplicar a las N fiestas** (solo viajan precio y apertura/cierre al tipo del mismo nombre y diseño). `components/admin/EtapasVenta.tsx`, `updateTipoEnOtrasFiestas` en `lib/db/index.ts`.
- **Guía de puesta en marcha** (Resumen, botón Ayuda): WhatsApp → PIN → Mercado Pago → precios → **Abrir la venta** (saca de Próximamente a las fiestas publicadas; solo con cobros reales). `components/admin/GuiaInicio.tsx`, `/api/admin/guia`, `/api/admin/eventos/abrir-venta`.
- **Pagos en lenguaje simple:** conectar Mercado Pago en 3 pasos (`components/admin/ConectarMercadoPago.tsx`). Ya no se elige "ambiente": lo detecta la clave (cuenta de prueba → modo prueba; si no, cobros reales) y una clave mal copiada no se guarda. Botón Pausar/Activar cobros. Talo y las pruebas quedaron en "Opciones avanzadas".
- **Textos del panel** sin tecnicismos: PIN del organizador / PIN de puerta, estados de compra (Pagada, Sin pagar…), colores con selector, aviso fijo abajo que se ve aunque la página esté scrolleada.
- **Mensaje de Próximamente editable** por fiesta (Fiesta → Venta de la fiesta), con botón para usarlo en todas. Migración `2026_11_mensaje_proximamente.sql` aplicada. En Próximamente la portada y la fiesta muestran el precio de los tipos que tienen "Mostrar el precio antes de abrir".
- **Descargar compras para Excel** (Compras → una fiesta o todas): respaldo propio, porque Supabase gratis no guarda copias automáticas. `lib/exportar.ts`, `/api/admin/ordenes/export`.
- **Sin cobros conectados la venta queda "en espera" sola** (pedido del usuario): las fiestas se publican abiertas, con la Anticipada a la vista y General/VIP en Próximamente como suspenso; mientras no haya un medio de pago real, en vez del formulario se ve "La compra online se habilita muy pronto" (más el mensaje editable de la fiesta) y la portada marca "MUY PRONTO". **Apenas el jefe conecta su Mercado Pago real, la compra se activa sola**, sin tocar nada más. `sinCobros` en `components/publico/CompraEntradas.tsx` y `FiestaCard.tsx`; el servidor igual rechaza el checkout sin medios.
- **Datos en la base real:** las 9 fiestas **publicadas** y abiertas; Anticipada $10.000 a la venta (hasta 7 días antes), General $18.000 abre sola cuando cierra la anticipada, VIP $35.000 con fecha a confirmar (precios de General y VIP ocultos); mensaje "Muy pronto habilitamos la compra online. Las anticipadas salen $10.000." en las 9; **Mercado Pago de prueba pausado** (la clave de prueba sigue guardada: Pagos → Activar cobros la vuelve a prender y muestra MODO PRUEBA); compras de prueba de Pinaroli borradas.
- **Recorrido local** (base real, 375 px y 1280 px): compra → Mercado Pago de prueba $10.000 aprobado → entradas → PDF → Mis entradas → puerta (válida / ya usada / otra fiesta) → etapas y Próximamente. `npm test` 114/114, lint y build OK.

### Aprendido
- **Pago de prueba de Mercado Pago:** el mail que pide el checkout tiene que terminar en **`@testuser.com`**. Con otro (ej. `@example.com`) MP responde "No pudimos procesar tu pago" y ni siquiera crea el pago. Tarjeta Visa `4509 9535 6623 3704`, `123`, `11/30`, titular `APRO`, DNI `12345678`, sin iniciar sesión en MP.
- **Dos servidores de prueba en la misma carpeta se pisan** (comparten `.next`: se rompen las fuentes y dan 404). Para un segundo servidor usar `NEXT_DIST_DIR=.next-preview` (configuración `dev-aislado` en `.claude/launch.json`, puerto 3105). Next toca `tsconfig.json` al arrancar: no commitear ese cambio.
- `vercel link` agrega `VERCEL_OIDC_TOKEN` a `.env.local` y líneas a `.gitignore`: se revirtieron.
- La CLI de Vercel quedó con sesión iniciada en esta PC (`npx vercel ...`); el conector de Vercel de Claude sigue sin acceso al equipo.

### Qué falta (en este orden)
1. ~~Elegir los PIN~~ ✅ hecho por el usuario el 10 nov (guardados en la base, seguros y distintos; el `1234` ya no entra en ningún lado, tampoco en la web local). Se cambian desde Panel → Seguridad. Si se olvidan: no hay recuperación desde la web; hay que borrar la fila de `app_pins` en Supabase y volver a crearlos desde la web local con `1234`.
2. **WhatsApp de contacto** (jefe): Panel → Marca. Sin él no aparecen los botones de ayuda, anulación ni "Avisame cuando abra".
3. **Conectar Mercado Pago real** (jefe): Panel → Pagos, 3 pasos. La compra se activa sola. Después, una compra real de una anticipada para confirmar que la plata entra, y anularla desde Compras.
4. **Probar en la dirección pública** lo que no se pudo probar en la compu: que Mercado Pago vuelve solo a la página, que en Actividad aparece "Mercado Pago … aprobado" (aviso automático) y la **cámara del scanner en un celular**. Se cubre con la compra real del paso 3.
5. **Plan de Vercel:** si piden pasar a pago o pausan el proyecto, subir a Pro el mismo proyecto (ver `docs/VERCEL-DEPLOY.md`).
6. Datos reales que el jefe quiera ajustar: hora, aforo (400), cupo de anticipadas (150), cierre de anticipadas, precios de General y VIP, política de anulación.


## Sesión 9 nov (noche) — base real, sin mail, Mis entradas

### Hecho
- **Base real conectada:** la `service_role` está en `.env.local`. El archivo había quedado guardado en UTF-16 (Bloc de notas) y Next no lo leía: se volvió a guardar en UTF-8. Si se edita a mano, guardarlo en **UTF-8**.
- **Supabase:** `junior-eventos` (ref `jllfdxxleszeimsxruva`) se **movió a la organización `paginaqr-eventos`**, junto al proyecto viejo (pausado, sin tocar). URL y claves no cambiaron. El conector de Supabase de Claude ya lo ve. Migración `reservas_y_problemas` aplicada; `npm run verify:supabase` todo ✅.
- **Probado contra la base real** (fiesta Pinaroli, en borrador): compra → reserva descuenta → pago simulado → 2 entradas → PDF → scanner (1ª válida, 2ª "usada") → anular 1 (vuelve el cupo) → estadísticas/compras/actividad; pago sin cupo → aviso → "Ya le devolví la plata" → devuelta. Quedan compras de prueba en Pinaroli: se borran con **Reiniciar ventas** antes de publicar.
- **Sin mail (decisión del usuario):** las entradas se entregan en pantalla + PDF, y el contacto con el organizador es por WhatsApp. Se apagó el envío en `approveOrden` (`lib/db/index.ts`; el código de mail queda en `lib/email/` por si algún día hay dominio) y se sacaron todos los textos que prometían mail. El mail del comprador queda solo como dato de contacto. **Ya no hace falta Resend ni dominio para lanzar.**
- **Mis entradas** (`/mis-entradas`): cada dispositivo (celular o compu) guarda sus compras aprobadas (`lib/entradas/guardadas.ts`, localStorage). La portada muestra "Tenés N compras en este dispositivo"; link en el pie. Desde otro dispositivo: WhatsApp → el organizador baja el PDF en Admin → Compras.
- **Aviso de mail mal escrito:** "¿Quisiste decir …@gmail.com?" al salir del campo y antes de seguir al pago (`sugerirEmail` en `lib/utils.ts`).
- **Contador de reserva** en la pantalla de pago ("Te guardamos tus entradas 09:58"); al llegar a cero, "Se terminó el tiempo" + "Elegir de nuevo".
- **Fallas arregladas:** el scanner tiraba un error (y podía romper la página) al cambiar de fiesta o salir si la cámara no había arrancado (compu sin cámara, permiso negado); las lecturas de Supabase reintentan ante cortes de red momentáneos (el resumen del panel fallaba entero).
- Probado en el navegador a 375 px y a 1280 px: portada, fiesta, compra, pago, éxito, Mis entradas.
- **Mercado Pago de prueba funcionando** (ver "Cómo probar Mercado Pago" en Pendientes). Arreglos que salieron de la prueba: en localhost no se manda vuelta automática ni aviso (MP los rechaza); con token de prueba no se manda el mail del comprador (si es de una cuenta real, MP rechaza el pago); la compra de prueba quedaba marcada "producción" (MP devuelve `live_mode` = true con cuentas de prueba: ahora decide el ambiente de Admin → Pagos); el "→ aprobado" se anotaba dos veces en Actividad.
- **Red:** la conexión de la PC con Supabase a veces tarda ~10 s en abrirse (`UND_ERR_CONNECT_TIMEOUT`). El cliente de Supabase (`lib/supabase/server.ts`) ahora reintenta lecturas y escrituras que no llegaron a salir; las escrituras que pudieron llegar no se repiten (no duplica compras). `NEXT_PUBLIC_APP_URL` local corregido a `:3100` (decía `:3000`).

### Ojo antes de lanzar
- **El WhatsApp de contacto está vacío en la base real** (Admin → Apariencia / cada fiesta). Sin eso no aparecen los botones de anular, "pago sin cupo", "no encuentro mi entrada" ni el de la portada. Es parte del paso 7 (datos del jefe).

## Sesión 9 nov (tarde) — riesgos de plata, visual y segunda pasada

### Hecho
- **Reservas de 15 minutos:** una compra sin pagar guarda sus entradas 15 min (cuentan contra cupo y aforo en la web y en el checkout). Constantes en `lib/entradas/tipos.ts` (`RESERVA_MINUTOS`, `LINK_PAGO_MINUTOS`). La fiesta muestra "Agotado" mientras las últimas están reservadas.
- **Link de Mercado Pago que vence** a los 10 min de la compra, en modo binario (aprobado o rechazado al instante) y sin efectivo (Rapipago/PagoFácil). Pasados 10 min, "Pagar" dice que la reserva venció. `lib/mercadopago/preferences.ts`.
- **Pago sin cupo:** si igual entra un pago y ya no quedan entradas (ej. transferencia tardía), no se emiten: la compra queda `problema = pago_sin_cupo`, el comprador ve "Se agotaron mientras pagabas, te devolvemos la plata" con su código, y Admin → Compras muestra un aviso rojo + chip "PAGO SIN CUPO · DEVOLVER" + botón "Ya le devolví la plata" (la deja como devuelta). Queda en Actividad.
- **Conteos completos:** Supabase cortaba en 1000 filas sin avisar (con 9 fiestas se pasaba rápido y contaba de menos). Ahora trae todo de a páginas (`lib/supabase/paginar.ts`) y, para contar cupos, pide solo 4 columnas por entrada.
- **Tope de compras por IP:** 15 compras iniciadas cada 10 min (`lib/limite.ts`, también lo usa el login).
- **Tarjeta rechazada ya no cierra la compra** (falla que venía de antes): si la persona prueba con otra tarjeta en el mismo checkout y paga, se emiten las entradas. Antes ese pago se ignoraba → cobrado sin entradas. Un pago aprobado o transferencia que llega para una compra rechazada/vencida la reabre.
- **Avisos de MP y Talo con reintento:** si falla algo momentáneo (base, red) responden error para que MP/Talo los reintenten. Antes respondían OK y la compra quedaba pendiente con la plata cobrada.
- **Admin → Compras → "Revisar pago":** consulta MP/Talo para una compra pendiente ("pagué y no me llegó"); si estaba paga, emite y manda el mail.
- **PIN en producción:** con la base nueva (`app_pins` vacía) y sin `ADMIN_PIN` en Vercel, el PIN de jefe era `1234`. Ahora en producción un PIN débil (1234 o menos de 6) nunca abre sesión: **hay que cargar `ADMIN_PIN` y `SCANNER_PIN` en Vercel** (ver paso 5).
- **Visual:** portada del celular con abanico de 3 flyers; imagen para compartir el link (portada y una por fiesta con flyer, nombre, fecha y lugar, letra Righteous: `app/opengraph-image.tsx`, `app/(publico)/fiesta/[slug]/opengraph-image.tsx`); la web muestra solo los medios de pago activos (antes siempre decía "Mercado Pago o Transferencia"); textos chicos a 12 px y más contraste; páginas de error y "no existe" con la marca; "Pago no realizado" deja probar de nuevo con la misma reserva; la pantalla de pago manda a las entradas si ya está paga.
- Otros: cerrar la fiesta no borra los "pago sin cupo"; el mail se reintenta aunque el envío tire excepción; `/api/talo/sync` no da error sin Talo; tests nuevos (reservas, pago sin cupo, reintentos, PDF/mail con emojis y HTML, login en producción).
- **Migración nueva:** `supabase/migrations/2026_11_reservas_y_problemas.sql` (columna `ordenes.problema` + índice). `npm run verify:supabase` avisa si falta.

### Para después (no hecho, anotado)
- **Compra:** aviso de mail mal escrito ("¿quisiste decir gmail.com?"), página `/mis-entradas` para reenviar por mail, contador "te guardamos tus entradas 09:58" en la pantalla de pago.
- **Puerta:** pantalla siempre encendida en el scanner y en la entrada, contador real "ingresaron X de Y", ingreso manual por nombre.
- **Menores:** si alguien paga dos veces la misma compra no se avisa; las reservas se podrían abusar (15 compras × 10 entradas por IP); nombres en alfabetos no latinos salen vacíos en el PDF; aprobación atómica en Postgres; partir `AdminDashboard.tsx`.

## Estado al 9 nov 2026 (mañana)

### Hecho
- **Login/Staff**: el acceso al staff se llama así en el header de la portada, en el pie y en la pantalla del PIN.
- **Modo prueba**: si los pagos son simulados o de prueba, la web muestra una barra "MODO SIMULACIÓN / MODO PRUEBA" (portada, fiesta, pago y éxito). Cada compra guarda `modo_pago` (`simulado` / `sandbox` / `produccion`): chip SIMULADA/PRUEBA en Compras y Emitidas, "ENTRADA DE PRUEBA" en el scanner y asunto `[PRUEBA]` en el mail. Admin → Pagos: estado de cada medio (Producción / Prueba / Apagado), guía para probar Mercado Pago con cuentas y tarjetas de prueba, checklist antes de lanzar, y "Probar" avisa si el token es de prueba o de producción y si no coincide con el ambiente. Publicar con pagos de prueba pide confirmación. Los avisos de Mercado Pago/Talo quedan en Actividad.
- **Próximamente** (por tipo y por fiesta): en Admin → Entradas y precios, "Estado de venta" = A la venta / Próximamente con fecha (cuenta regresiva, abre sola) / Próximamente fecha a confirmar, y "Mostrar el precio antes de abrir". En Admin → Fiesta, bloque "Venta de la fiesta" igual. En la web: tarjetas PRÓXIMAMENTE sin precio ni cantidad (el precio tampoco viaja en la API), "Avisame cuando abra" por WhatsApp, badge "ANTICIPADAS A LA VENTA". Datos de ejemplo: Anticipada a la venta, General abre sola cuando cierra la anticipada, VIP a confirmar.
- **Anulaciones a mano** (el comprador escribe por WhatsApp; plazo de ~4 horas, texto editable en Admin → Marca → "Política de anulación"): Admin → Compras → "Anular…" → elegir entradas, motivo y "Ya le devolví la plata". La entrada da rojo "Entrada anulada" en la puerta, desaparece del PDF, el cupo vuelve y queda en Actividad. Una entrada que ya ingresó no se puede anular. Sin API de reembolso de Mercado Pago (la plata la devuelve el jefe). Recaudado se muestra neto de lo devuelto.
- **Marca Junior Eventos**: isotipo y nombre oficiales (desde `Desktop\plan\icons`, preparados con `node scripts/preparar-marca.mjs <carpeta>` en `public/marca/`), títulos en **Righteous** (parecida a las letras del logo), dorado se mantiene, magenta solo en el logo. Íconos de la app y favicon con el isotipo (`node scripts/make-icons.mjs --from public/marca/isotipo-claro.png`). Logo en la cabecera del PDF y del mail.
- **Tests automáticos**: `npm test` (vitest, 45 pruebas, base en memoria): entradas solo con pago aprobado, cupos, precio congelado, Próximamente, avisos de MP/Talo (aprobado, rechazado, duplicado, monto menor), puerta, anulaciones, sesión firmada.
- **Seguridad (arreglado)**:
  - La sesión del staff era una cookie sin firmar (`admin:1`): cualquiera podía falsificarla y entrar al panel. Ahora está firmada (HMAC) y vence a las 12 h. Clave: `AUTH_SECRET` o, si no está, la `SUPABASE_SERVICE_ROLE_KEY`.
  - Límite de 8 intentos fallidos de PIN cada 10 minutos por IP.
  - `app_pins` y `app_payments` no tenían RLS: la clave pública (que va en el navegador) podía leer los PINs y el token de Mercado Pago. Ahora tienen RLS. **El proyecto de junio `paginaqr-eventos` sí existe (pausado) y mientras estuvo activo tenía ese problema: para lanzar, cargar un token de Mercado Pago de producción NUEVO (regenerado en el panel de MP), no el de junio.**
  - Sin `APP_MODE` en el deploy de producción de Vercel la app caía en "simulación" (entradas gratis). Ahora en producción nunca se simula; si no hay medios de pago, no deja comprar.
  - El pago de MP se aprueba solo si el monto pagado cubre la compra.
  - El precio viejo de la fiesta (`eventos.precio`) ya no se publica.
- **Supabase nuevo**: proyecto `junior-eventos` (ref `jllfdxxleszeimsxruva`, São Paulo, plan gratis) en la org `lovera2025's Org`. Ya tiene `schema.sql`, `storage.sql`, la migración `2026_11_modo_prueba_proximamente_anulaciones.sql` y el seed de las 9 fiestas (en borrador). URL y clave pública ya están en `.env.local`.
  - **Decisión (9 nov): se lanza con `junior-eventos`.** El de junio `paginaqr-eventos` (otra cuenta/org, ref `vzstuqpbqaunuhcuitix`) queda **pausado** con los PINs y ventas de junio. Supabase permite 2 proyectos gratis activos por dueño: `lovera2025` tiene ArguelloApp + junior-eventos. **ArguelloApp no se pausa nunca.**

### Acceso y cuentas (para probar)
- **No hay registro ni usuarios.** Los compradores compran sin cuenta (nombre + mail). El staff entra solo con PIN en **Login/Staff**: un PIN de jefe (panel + scanner) y uno de puerta (solo scanner).
- **PIN local de prueba:** el que está en `.env.local` (`ADMIN_PIN` / `SCANNER_PIN`). Hoy los dos son el de prueba `1234`, así que entra como jefe. Con la base real, mientras `app_pins` esté vacía, se usan esos mismos.
- Para probar la puerta aparte: Admin → Seguridad → Cambiar PINs (6+ dígitos, distintos). **Antes de lanzar hay que cambiarlos sí o sí.**
- Los PINs de junio quedaron en el proyecto pausado `paginaqr-eventos`; no se traen (decisión 9 nov).

### Cómo probar hoy
- **Sin la service role**, la app usa la base en memoria: lo que compres se borra al reiniciar el servidor. Con la clave pegada queda guardado en Supabase.
- **En la compu:** `npm run dev` → http://localhost:3000. **En el celular (misma WiFi):** http://IP-de-la-PC:3000 sirve para comprar, pero la **cámara del scanner necesita https**: probarla en la versión de Vercel o con la webcam de la compu en localhost.
- **Pagos:** sin Mercado Pago configurado, el pago se aprueba/rechaza con los botones de simulación (barra "MODO SIMULACIÓN"). Para tarjetas de prueba de MP hace falta el Access Token del vendedor de prueba (paso 4).

### Conector de Supabase de Claude (importante)
- El 9 nov el conector se cambió a la cuenta/org vieja **`paginaqr-eventos`** para buscar lo de junio. **Hoy Claude solo ve el proyecto pausado de junio, no `junior-eventos`.**
- Para que Claude pueda volver a trabajar sobre `junior-eventos`: Claude → Configuración → Conectores → Supabase → Desconectar → Conectar → elegir la organización **`lovera2025's Org`**. (La app en sí no depende del conector: usa las claves de `.env.local` / Vercel.)
- No se pudo reactivar `paginaqr-eventos`: límite de 2 proyectos gratis activos por dueño (ArguelloApp + junior-eventos). **ArguelloApp no se pausa nunca.**

### Probado (9 nov, local)
- Portada, fiesta, pago simulado, éxito, PDF (3 páginas con logo), admin (Compras, Anular, Entradas y precios, Pagos), /staff en 375 px sin scroll horizontal.
- Por API: General próximamente → checkout 400; email inválido → 400; antes de aprobar entradas/PDF → 409; puerta válida → ya usada → otra fiesta; anular entrada usada → error; anular con devolución → rojo en la puerta, PDF individual 410, cupo +1, recaudado neto; cookie falsificada → 401.
- `npm test` (45/45), `npm run lint` y `npm run build` sin errores.
- **No probado todavía**: Supabase real desde la app (falta la service role), Mercado Pago de prueba, mail real, cámara del scanner, deploy.

## Sesión anterior (7 nov 2026)

### Hecho
- **Varias fiestas a la vez.** Ya no existe "el evento activo": la portada muestra todas las fiestas en `venta` o `pausado`. Cada una tiene su página `/fiesta/<slug>` con flyer, cuenta regresiva, selector de entradas y compra.
- **Tipos de entrada por fiesta** (tabla `tipos_entrada`): nombre, precio, cupo, venta desde/hasta, diseño (`anticipada`, `general`, `vip`, `custom`), beneficios, activo, orden. Se editan en **Admin → Entradas y precios**, con vista previa en vivo.
  - El precio se **congela en la compra** (`ordenes.precio_unitario`); cambiarlo después no toca lo vendido.
  - Al aprobar el pago se revalida cupo del tipo **y** aforo de la fiesta.
  - Cada entrada guarda `tipo_nombre` y `estilo` (si renombrás o borrás el tipo, lo emitido no cambia). Un tipo con ventas no se borra: se desactiva.
- **Entrada digital** con 3 diseños (Anticipada con cinta naranja, General con color de la fiesta, VIP negro y dorado). Mismo diseño en pantalla (`components/entradas/EntradaCard.tsx`), PDF (`lib/pdf/ticket.ts`, pdf-lib, A6) y mail. Colores en `lib/entradas/estilos.ts`.
- **Solo se libera con pago confirmado**: `/api/ordenes/[id]/tickets` y los PDF devuelven 409 si la orden no está `aprobado`.
- **Descargas**: `/api/ordenes/[id]/pdf` (todas) y `/api/entradas/[ticketId]/pdf` (una). Botones en la pantalla de éxito y en el mail.
- **Mail reactivado** (`lib/email/notify.ts`): se manda una sola vez al aprobar (reserva con `email_sent_at`). Si falla, la compra igual se ve en pantalla.
- **Puerta**: `verifyTicket(ticketId, eventoId)` con avisos por color en el scanner: verde válido (badge VIP dorado), amarillo "ya ingresó HH:MM", rojo cancelada, naranja "es de otra fiesta" (no gasta la entrada), gris "QR no reconocido". Sonido y vibración. El scanner elige la fiesta arriba (se recuerda en el teléfono).
- **Staff sin escribir URLs**: `/staff` con teclado de PIN. El PIN decide el rol (admin → Panel + Scanner; scanner → solo Scanner). `/admin` y `/scanner` sin sesión redirigen a `/staff`. Candado discreto en el footer. PWA "JE Staff" (`public/manifest.json`, íconos generados con `node scripts/make-icons.mjs`).
- **Admin**: selector de fiesta arriba, botón "+ Nueva fiesta" (crea en borrador con un tipo General), pestañas nuevas **Entradas y precios**, **Marca** (nombre, logo, contacto globales) y en Resumen **Ventas de todas las fiestas** (vendidas/aforo, desglose por tipo, recaudado, ingresaron). Compras y Emitidas muestran el tipo; Emitidas filtra por tipo.
- **Diseño**: negro + dorado, Montserrat + Inter + Great Vibes, partículas, marquee de fechas, tarjetas con tilt (framer-motion). Mockups en Claude Design: https://claude.ai/artifact/JTqQ3y25KbpoxKcrFW9QR8
- **Datos**: los 9 flyers están en `public/flyers/<slug>.png` (copia en `imagen/flyers/`). En modo local (mock) se cargan solas las 9 fiestas con Anticipada $15.000 (cupo 150, hasta 7 días antes), General $18.000 y VIP $35.000 (cupo 40). **Precios, hora (22:00) y aforo (400) son de ejemplo.**

### Probado (modo local, navegador integrado)
- Compra 3 × VIP → con pago pendiente las entradas y el PDF dan 409 → simular pago → aparecen las 3 con QR y diseño VIP.
- PDF de VIP, Anticipada y General renderizado y revisado (3 diseños distintos).
- Puerta por API: válida → ya usada (con hora) → otra fiesta (no la gasta) → QR inválido.
- Anticipada cerrada → checkout rechazado. VIP con cupo 1 → segunda compra rechazada. Borrar tipo con ventas → bloqueado. Cambiar precio VIP → lo recaudado no cambia.
- Login `/staff` → redirige a `/admin`. Sin scroll horizontal en 375 px.
- `npm run build` y `npm run lint` sin errores.
- **No probado**: cámara del scanner (el navegador integrado no tiene cámara), Mercado Pago/Talo reales, Supabase real, envío real de mails.

## Pendiente para retomar (en este orden)

**Hecho el 9 nov:** service role ✅, migración ✅, conector de Supabase ✅, primera vuelta con la base real ✅, **Mercado Pago de prueba ✅** (ver abajo).

**Antes de lanzar (10 nov) — checklist**
1. **Precio de la Anticipada de Pinaroli:** hoy está en **$1.000** (se bajó para probar). Volverla al precio real.
2. **Datos reales del jefe** (paso 7 de abajo), sobre todo el **WhatsApp de contacto** (vacío).
3. **PINs fuertes:** Admin → Seguridad en la base real, y `ADMIN_PIN`/`SCANNER_PIN` en Vercel.
4. **Vercel** (paso 5) → **deploy** (paso 6) → **compra de prueba en la URL pública** con el token de prueba (ahí sí vuelve sola de MP y llega el aviso automático/webhook) → probar también `OTHE` y `OTHE`→`APRO` en el mismo checkout → **cámara del scanner en un celular**.
5. **Salir a producción** (paso 8): token de MP de producción del jefe, ambiente Producción, **Reiniciar ventas** en cada fiesta (borra las compras de prueba: hay varias en Pinaroli), publicar.

**Cómo probar Mercado Pago (aprendido el 9 nov)**
- El token de prueba es el de **Credenciales de prueba** de la app (`APP_USR-…`, de un vendedor de prueba que MP crea solo). En Admin → Pagos va con ambiente **Prueba (sandbox)**; "Probar" dice "token de PRUEBA".
- **Pagar sin iniciar sesión en MP** ("Tarjeta" → Visa `4509 9535 6623 3704`, `123`, `11/30`, titular `APRO`, DNI `12345678`, mail inventado). Funciona en una ventana **sin sesión de Mercado Pago**: si el navegador tiene tu cuenta real de MP abierta (o la del vendedor de prueba), MP muestra tus tarjetas reales o "Una de las partes con la que intentás hacer el pago es de prueba". Cuenta Comprador de prueba creada ("buyer Test User"), no hizo falta.
- En la PC (localhost) MP **no vuelve solo** ni avisa: después de pagar hay que abrir la pantalla de éxito de la compra; la web busca el pago y emite las entradas. En la URL pública vuelve solo.
- Probado el 9 nov: compra `6c15ad8b` → pago `188759307070` aprobado → compra aprobada → 1 entrada. **No probado con MP real:** `OTHE` (rechazada) y `OTHE`→`APRO` (tienen test automático; probarlos en la URL pública).
5. **Vercel:** autorizar el equipo `maximiliano-loveras-projects` para el conector de Claude (o cargar a mano en el dashboard): `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` de `junior-eventos`, `AUTH_SECRET` (texto largo al azar), `APP_MODE=production`, `NEXT_PUBLIC_APP_URL` (ya no hace falta `RESEND_*`: sin mail), **`ADMIN_PIN` y `SCANNER_PIN` (6+ dígitos, distintos: sin esto no se puede entrar al panel en producción)**. **Borrar `MP_ACCESS_TOKEN` de Vercel** (token productivo de junio): si queda, se usa cuando la tabla de pagos está vacía y las pruebas cobrarían de verdad. Hoy la web de junio (https://jreventos-entradas.vercel.app) apunta al proyecto pausado y muestra "No hay evento activo". Ver `docs/VERCEL-DEPLOY.md`.

**Mañana 10 nov — lanzamiento (solo si todo lo de arriba anduvo y el usuario da el OK)**
6. **Deploy y webhook real:** push de `rediseno-recepciones`, PR y merge a `main` (Vercel despliega solo). En MP → tu app → **Configuración de webhooks**: `https://<dominio>/api/webhook-mp`, evento Pagos (para el token de prueba y después para el de producción). En la URL pública repetir una compra de prueba y ver en Actividad "MP … → aprobado (PRUEBA)" y la cámara del scanner en el celular.
7. **Datos reales del jefe:** precios, hora, aforo, cierre de anticipadas, **WhatsApp de contacto (hoy vacío en la base real: sin él no aparecen los botones de anular, pago sin cupo, "no encuentro mi entrada" ni el de la portada)**, texto de la política de anulación.
8. **Salir a producción:** token de MP de producción **nuevo** con ambiente Producción → "Probar" dice PRODUCCIÓN → Reiniciar ventas en cada fiesta (borra las compras de prueba; solo en borrador) → PINs fuertes → Publicar cada fiesta. El aviso MODO PRUEBA desaparece solo.
9. ~~Mail real~~: descartado (9 nov). Las entradas se entregan en pantalla + PDF.

**Después**
10. Puerta: pantalla siempre encendida en el scanner, contador real "ingresaron X de Y", ingreso manual por nombre si falla la cámara. Exportar ventas a Excel, compra mixta de tipos.

### Archivos clave del rediseño
| Tema | Archivos |
|------|----------|
| Reglas de tipos y disponibilidad | `lib/entradas/tipos.ts` |
| Diseños de entrada | `lib/entradas/estilos.ts`, `components/entradas/EntradaCard.tsx`, `lib/pdf/ticket.ts` |
| Datos (mock / Supabase) | `lib/db/index.ts`, `lib/mock/db.ts`, `lib/mock/seed.ts`, `lib/supabase/queries.ts` |
| Público | `app/(publico)/page.tsx`, `app/(publico)/fiesta/[slug]/page.tsx`, `components/publico/*` |
| Mis entradas (por dispositivo) | `app/(publico)/mis-entradas/page.tsx`, `components/publico/MisEntradasLista.tsx`, `lib/entradas/guardadas.ts` |
| Pago y éxito | `app/(publico)/comprar/pago/page.tsx`, `app/(publico)/compra/exito/page.tsx`, `components/comprar/TicketQrPanel.tsx` |
| Staff | `app/staff/page.tsx`, `components/auth/PinGate.tsx`, `components/scanner/QRScanner.tsx` |
| Admin | `components/admin/AdminDashboard.tsx`, `TiposEntradaPanel.tsx`, `BrandingForm.tsx`, `VentasGenerales.tsx` |
| SQL | `supabase/schema.sql`, `supabase/migrations/2026_11_modo_prueba_proximamente_anulaciones.sql`, `supabase/seeds/recepciones_2026.sql` |
| Modo prueba | `lib/payments/modo.ts`, `lib/payments/methods.ts`, `components/publico/AvisoModoPrueba.tsx`, `components/admin/ChecklistPruebas.tsx` |
| Próximamente | `lib/entradas/tipos.ts` (`fiestaEnProximamente`, `tipoEnProximamente`, `tipoParaPublico`), `components/publico/CompraEntradas.tsx` |
| Anulaciones | `lib/entradas/anulaciones.ts`, `components/admin/AnularModal.tsx`, `app/api/admin/ordenes/[id]/anular/route.ts` |
| Sesión staff | `lib/auth/session.ts`, `lib/auth/cookies.ts`, `app/api/auth/pin/route.ts` |
| Marca | `public/marca/`, `components/publico/Marca.tsx`, `scripts/preparar-marca.mjs`, `scripts/make-icons.mjs` |
| Reservas y pago sin cupo | `lib/entradas/tipos.ts` (`reservasVigentes`), `lib/payments/reserva.ts`, `lib/payments/problemas.ts`, `app/api/admin/ordenes/[id]/devuelta`, `.../revisar` |
| Supabase de a páginas / tope por IP | `lib/supabase/paginar.ts`, `lib/limite.ts` |
| Imagen para compartir | `app/opengraph-image.tsx`, `app/(publico)/fiesta/[slug]/opengraph-image.tsx`, `lib/og.ts` |
| Tests | `tests/*.test.ts`, `vitest.config.mts` |

---

# Historial anterior (junio 2026)

## Meta de junio

| Hito | Fecha |
|------|-------|
| **Sistema operativo** (venta real, mail, admin, scanner) | **Lunes 15 jun 2026 — tarde** |
| **Evento en vivo** (Fiesta de Promo / JR Eventos) | **Viernes 20 jun 2026** |

**Operativo** = subir imágenes desde admin, compra con **Mercado Pago real** o **Talo Pay**, webhook → tickets/QR, **email con logo**, scanner una vez por entrada, PIN fuerte en producción (sin `1234`).

---

## Estado al 15 jun 2026 (noche) — Pagos duales implementados

### ✅ Hecho en este bloque
- **Mercado Pago + Talo Pay** ambos configurables desde **Admin → Pagos** (sin Vercel, sin redeploy)
- El comprador **elige** el método al pagar (tarjeta MP o transferencia Talo)
- Si solo uno está activo → va directo; ninguno → modo simulación
- Credenciales guardadas en Supabase (`app_payments` extendido con columnas MP + toggles on/off)
- Reembolso con Talo: marca en DB. Reembolso con MP: llama a API de MP
- Commit: `a1254d7` — desplegado en Vercel

### ⚠️ Migración SQL pendiente (correr en Supabase)
Archivo: `supabase/migrations/app_payments_mp.sql`
```sql
ALTER TABLE app_payments
  ADD COLUMN IF NOT EXISTS mp_access_token TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mp_environment TEXT NOT NULL DEFAULT 'production'
    CHECK (mp_environment IN ('sandbox', 'production')),
  ADD COLUMN IF NOT EXISTS talo_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS mp_enabled BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE ordenes
  ADD COLUMN IF NOT EXISTS payment_method TEXT
    CHECK (payment_method IS NULL OR payment_method IN ('mp', 'talo'));
```

### ✅ Reembolsar deshabilitado visualmente
**Por qué:** MP retiene fondos de tarjeta hasta días después (ej. 2 jul para pago del 15 jun). No se puede reembolsar hasta que MP libere los fondos.

**Implementado:**
- Botón **Reembolsar** en Admin → Compras: **deshabilitado** (opaco, no clickeable) + texto *"Deshabilitado temporalmente"* debajo
- Aviso amarillo en Admin → Pagos: *"Los reembolsos están temporalmente deshabilitados"*
- Solo cambios en `AdminDashboard.tsx` (backend de refund intacto y listo)
- Para reactivar: revertir las dos partes en `AdminDashboard.tsx` (2 min cuando jefe lo pida)

---

Entre el 16 y el 19: solo pruebas y ajustes menores — **no features grandes**.

---

## Estado actual

| Item | Estado |
|------|--------|
| Planificación completa | ✅ Hecho |
| Repo Git `paginaQR` | ✅ GitHub (lovera2025/paginaQR) |
| **Fase A — Mock local** | ✅ Completa |
| **Fase B — Supabase** | ✅ Conectada (proyecto `paginaqr-eventos`) |
| **Vercel — demo online** | ✅ Deploy + env vars |
| URL producción | ✅ https://jreventos-entradas.vercel.app |
| Evento demo configurado | ✅ Fiesta de Promo + flyer + Junior Eventos |
| QR + scanner (1 uso por entrada) | ✅ Funciona |
| Reembolso en DB + invalidación scanner | ✅ Funciona |
| Upload logo/flyer en admin | ✅ Bloque 1 (vie 12) |
| Botones Admin / Scanner en UI | ✅ Bloque 1 (vie 12) |
| Branding "JR Eventos" (título pestaña) | ✅ Bloque 1 (vie 12) |
| Feedback reembolso / baja en admin | ✅ Bloque 1 (vie 12) |
| Google Maps en admin | ✅ Bloque 1 (vie 12) |
| Formato fecha landing (`· 20:00 hs`) | ✅ vie 12 — commit `14c9a5a` |
| Resend (emails con QR) | ✅ Producción — inline CID (Gmail OK) · QR solo en mail |
| `/compra/exito` sin QR en pantalla | ✅ Mensaje “QR enviado al mail” |
| `email_sent_at` (idempotencia mail) | ✅ Migración SQL |
| Reiniciar ventas (admin) | ✅ Solo `borrador` · confirmación `REINICIAR` |
| Estados evento (borrador/venta/finalizado) | ✅ Abrir venta · Cerrar evento |
| Historial eventos pasados | ✅ **Hecho — 14 jun** |
| Crear nuevo evento (desde admin) | ✅ **Hecho — 14 jun** |
| Botón Staff en landing | ✅ Nav hero → `/admin` |
| PINs en Supabase (`app_pins`) | ✅ Cambiar desde Admin → Seguridad |
| Invalidar sesión al cambiar PIN | ✅ Mensaje + re-login con PIN nuevo |
| Mercado Pago (Checkout Pro) | ✅ **Productivo probado — 15 jun madrugada** |
| Webhook `/api/webhook-mp` + sync `/api/mp/sync` | ✅ Configurado (prueba + productivo en panel MP) |
| Reembolso vía API MP | ✅ Implementado (`lib/mercadopago/refund.ts`) · probar antes del evento |
| Precio venta definitivo | ⚠️ **$8.000** en admin (prueba fue $1.000) |
| PIN fuerte en producción | ⚠️ Cambiar desde Seguridad (no dejar `1234`) |
| `APP_MODE=production` en Vercel | ⚠️ Recomendado antes de abrir venta |
| Dominio propio | ❌ Opcional (ej. entradas.jreventos.com) |

**Momento exacto:** Compra **real con MP productivo** OK (redirect → webhook/sync → mail QR → scanner). Evento sigue en **`borrador`**. Sandbox MP falló (mezcla test/real); producción OK tras **redeploy** con `MP_ACCESS_TOKEN` productivo.

**Lecciones MP (15 jun):**
- Sin **redeploy** en Vercel, el token viejo sigue activo → error *“una de las partes es de prueba”*.
- Comisión MP ~**4,1%** (ej. $1.000 → neto ~$959 en cuenta del hijo).
- Acreditación tarjeta puede demorar (ej. disponible **2 jul**) — avisar al jefe.
- Solo hace falta **`MP_ACCESS_TOKEN`** (Checkout Pro); Public Key no se usa.

**Commits recientes:** `a965f26` (redeploy MP prod) · `1de2524` (Checkout Pro + webhook) · `5050c7f` (PINs) · `e6ef189` (historial)

---

## Mercado Pago — cuenta y decisión

- **Integración elegida:** Checkout Pro (redirect + webhook). No link de pago suelto, no Checkout API.
- **Cuenta:** Mercado Pago del **hijo** del jefe (amigo de confianza del dev).
- **La plata del evento cae en esa cuenta MP** (reembolsos también salen de ahí).
- **App:** "JR Eventos Entradas" · Checkout Pro · credenciales **productivas activas** (15 jun).
- **Vercel:** `MP_ACCESS_TOKEN` = Access Token **productivo** · redeploy obligatorio al cambiar.
- **Webhook:** `https://jreventos-entradas.vercel.app/api/webhook-mp` · evento **Pagos** · modos prueba + productivo en panel MP.
- **Implementación:** `lib/mercadopago/` · `app/api/webhook-mp` · `app/api/mp/sync` · `app/api/mp/preference` · commit `1de2524`.

---

## Auth — sin cuentas de usuario

- Admin y scanner: **dos PINs distintos** (admin = panel completo; scanner = solo puerta).
- **Fuente principal:** tabla Supabase `app_pins` (texto plano, una fila `default`).
- **Fallback:** si la tabla está vacía, usa `ADMIN_PIN` / `SCANNER_PIN` de Vercel (solo arranque).
- **Cambiar PINs:** Admin → **Seguridad** → **Cambiar PINs** (no hace falta entrar a Vercel).
- Al cambiar: sube `pin_revision` → sesiones viejas invalidadas → mensaje *“El PIN fue actualizado…”*.
- Cookie de sesión: `rol:revision` · duración 12 h.
- No hay registro/login con email (postergar Supabase Auth).
- Admin logueado puede abrir `/scanner` sin re-PIN.
- **Antes del evento:** cambiar PINs de prueba (`1234`) desde Seguridad.

---

## URLs

| Qué | URL |
|-----|-----|
| Landing | https://jreventos-entradas.vercel.app |
| Comprar | /comprar |
| Admin | /admin (PIN admin) |
| Scanner | /scanner (PIN scanner) |
| Staff (landing) | Botón **Staff** en nav del hero → `/admin` |

**Nota UX:** **Staff** en nav del hero. Link Admin también en footer. **Scanner** en header del panel admin.

Local: `npm run dev` → http://localhost:3000

Guías: `docs/SUPABASE-SETUP.md`, `docs/VERCEL-DEPLOY.md`

---

## Qué es el sistema

Sistema de venta de entradas para eventos (Argentina). Marca: **Junior Eventos / JR Eventos**.

- Web pública: landing → compra sin cuenta → pago (MP) → QR único **por entrada**
- Scanner (`/scanner`): PWA, valida ingreso (PIN); cada QR vale **una sola vez**
- Admin (`/admin`): contadores en vivo, listas, branding, upload imágenes, bajas/reembolsos (PIN)

**Stack:** Next.js 14, Supabase (+ Storage), Vercel, Mercado Pago Checkout Pro, Resend

---

## Modelo de datos

### `ordenes` — estado: pendiente | aprobado | rechazado | reembolsado
### `tickets` — solo existen si orden aprobada. Campos: usado, cancelado
**NO hay `pagado` en tickets.** Varias entradas en una compra = **un ticket/QR por entrada** (no uno solo para toda la orden).

**Hecho Fase C (parcial):** `email_sent_at` en orden · mail Resend con adjuntos inline (`contentId` camelCase + QR base64).

**Pendiente Fase C:** snapshot de branding al comprar (para mails históricos si admin edita evento).

---

## Plan lógico anti-bugs (decisiones acordadas)

Objetivo: construir en capas, probar cada pieza sin ensuciar datos reales, y no mezclar “prueba” con “evento archivado”.

### Orden de implementación (actualizado 13 jun noche)

| # | Bloque | Estado |
|---|--------|--------|
| 1 | **Resend** | ✅ Mail + QR por entrada (pago simulado) |
| 2 | **Reiniciar ventas** | ✅ Solo borrador |
| 3 | **Estados evento** | ✅ borrador → venta → finalizado |
| 4 | **Historial** | ✅ Pestaña + crear evento |
| 5 | **PINs Supabase** | ✅ Cambiar desde admin · invalidar sesión |
| 6 | **Mercado Pago** | ✅ Checkout Pro + webhook + compra real probada |
| 7 | **Ops prod** | ⚠️ **Hoy lun 15 tarde** — PINs, precio $8k, demo jefe, abrir venta |

**Decisión acordada (13 jun):** Historial **antes** que MP — MP es más sensible; conviene tener archivado/listas listas antes de plata real.

### Ciclo de prueba (borrador — con MP productivo)

```
Reiniciar ventas → /comprar → MP (tarjeta real) → mail QR → scanner
→ reembolso opcional → Reiniciar otra vez
```

(Simulación verde/rojo solo si no hay `MP_ACCESS_TOKEN` en Vercel.)

### Capacidad y contadores (cómo funciona hoy)

- **Capacidad** = máximo entradas a vender (Admin → Apariencia). 1 ticket = 1 persona = 1 QR.
- **Contadores** no se cargan a mano: se calculan de `tickets` + `ordenes`.
- **Disponibles** = `capacidad − tickets activos (no cancelados)`.
- Al comprar, el servidor bloquea si no hay cupo (`lib/supabase/queries.ts`).
- Stats/contadores filtrados por `evento_id` del evento activo ✅

### Idempotencia (evitar bugs)

| Acción | Regla |
|--------|--------|
| Mail | Solo enviar si `email_sent_at` es null en la orden |
| Webhook MP | No duplicar tickets si mismo `mp_payment_id` · sync en `/compra/exito` como respaldo |
| Reiniciar | Botón disabled mientras corre; confirmación `REINICIAR` |
| Cambiar PIN | Pedir PIN admin actual; subir `pin_revision`; invalidar cookies |

---

## Estados del evento e historial

### Estados (`eventos.estado`)

| Estado | Venta | Reiniciar ventas | Uso |
|--------|-------|------------------|-----|
| `borrador` | No (o solo prueba interna) | ✅ Sí | Config + pruebas Resend/scanner |
| `venta` | ✅ Pública | ❌ No | Evento del 20 con MP |
| `finalizado` | ❌ | ❌ | **Historial** — no borrar datos |

Solo **un** evento con `activo = true` en borrador/venta a la vez.

### Dos botones distintos (no confundir)

| Botón | Cuándo | Efecto |
|-------|--------|--------|
| **Reiniciar ventas** | Solo `borrador` / pruebas | DELETE órdenes + tickets (CASCADE) + activity del evento actual |
| **Cerrar evento** | Post-fiesta real | `estado = finalizado`, `activo = false`; **datos intactos** |

**Nunca** usar Reiniciar después de ventas reales — se pierde historial y trazabilidad de plata.

### Historial — qué mostrar por evento pasado

**Resumen:** vendidas, capacidad, recaudado, reembolsado, ingresaron, sin usar, canceladas.

**Detalle (solo lectura):**
- Lista **compradores** (órdenes: nombre, email, cantidad, monto, estado, fecha)
- Detalle **entradas** por orden (nº entrada, usado/cancelado, hora ingreso)

Admin → pestaña **Historial** → elegir evento → ver stats + tablas.

### Cerrar evento → nuevo evento

1. Botón **Cerrar evento y archivar** → `finalizado`
2. Rechazar órdenes `pendientes` si quedaron
3. **Crear nuevo evento** (borrador) para la próxima fiesta
4. El evento del 20 queda consultable para siempre en Historial

---

## Reiniciar ventas — implementado ✅

- API: `POST /api/admin/reset-ventas` · body `{ confirmacion: "REINICIAR" }`
- UI: Admin → **Resumen** · botón rojo + modal
- Solo si `evento.estado === 'borrador'`
- Borra: `ordenes` del evento (tickets CASCADE) + `activity_log`
- **No** borra `eventos` ni Storage
- Efecto: contadores 0 · QRs viejos → scanner “Entrada no válida”
- **No archiva** en historial — distinto de **Cerrar evento**

## Estados evento — implementado ✅

- Columna `eventos.estado` · migración `supabase/migrations/evento_estado.sql`
- API: `POST /api/admin/evento/estado` · `{ accion: "abrir_venta" | "cerrar" }`
- **Abrir venta:** borrador → venta (bloquea Reiniciar)
- **Cerrar evento:** venta → finalizado + `activo = false` (datos intactos en DB)
- Lógica: `lib/evento/estado.ts`

## PINs — implementado ✅ (14 jun)

- Tabla: `app_pins` · migración `supabase/migrations/app_pins.sql`
- Campos: `admin_pin`, `scanner_pin`, `pin_revision`, `updated_at`
- Lectura: `lib/auth/pins.ts` → Supabase primero, env Vercel si no hay fila
- Login: `POST /api/auth/pin` · sesión con revisión en cookie
- Validación sesión: `GET /api/auth/check` · `requireAuth()` en APIs admin/scanner
- Cambiar: `POST /api/admin/pins` · body `{ pinActual, pinAdminNuevo, pinScannerNuevo }`
- UI: Admin → **Seguridad** → **Cambiar PINs** (sin guía Vercel)
- Reglas: mínimo 6 caracteres · admin ≠ scanner · confirmación en formulario
- Efecto al guardar: `clearAuthCookie()` → reload → PinGate con mensaje amarillo

**Migración Supabase (una vez):**

```sql
CREATE TABLE IF NOT EXISTS app_pins (
  id TEXT PRIMARY KEY DEFAULT 'default',
  admin_pin TEXT NOT NULL,
  scanner_pin TEXT NOT NULL,
  pin_revision INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ DEFAULT now()
);
```

**Probar:** Seguridad → Cambiar PINs → re-login admin + scanner con PINs nuevos.

---

## Resend — guía setup (gestión, antes/durante código)

**Proveedor:** [Resend](https://resend.com) — servicio confiable, API simple, usado en producción con Next.js/Vercel. **Plan free: $0** — 3.000 mails/mes, 100/día (alcanza para ~300 entradas en un evento). No usar SMTP casero para QR transaccionales.

### Paso 1 — Cuenta

1. Entrá a https://resend.com/signup
2. Registrate (GitHub o email)
3. Verificá tu email de cuenta

### Paso 2 — API Key

1. Dashboard → **API Keys** (https://resend.com/api-keys)
2. **Create API Key** → nombre ej. `JR Eventos dev`
3. Permiso: **Sending access** (suficiente)
4. Copiá la key (`re_...`) — **solo se muestra una vez**
5. Pegar en `.env.local` y Vercel (nunca en GitHub):

```env
RESEND_API_KEY=re_xxxxxxxx
RESEND_FROM=JR Eventos <onboarding@resend.dev>
```

### Paso 3 — Probar sin dominio propio (recomendado ahora)

Resend incluye remitente de prueba:

- **From:** `onboarding@resend.dev`
- Podés enviar a **tu Gmail** (y emails que verifiques en Resend → **Domains** → sin dominio, en plan free a veces solo destinatarios verificados)

Para pruebas: usá **tu propio Gmail** como comprador en `/comprar`.

### Paso 4 — Producción (antes del evento 20, opcional)

1. Resend → **Domains** → Add domain (ej. dominio del organizador)
2. Agregar registros DNS (SPF, DKIM) que indica Resend
3. Cuando verifique: `RESEND_FROM=Entradas <entradas@tudominio.com>`
4. Mejor deliverability a Gmail de compradores

### Paso 5 — Variables completas (local + Vercel)

```env
RESEND_API_KEY=re_...
RESEND_FROM=JR Eventos <onboarding@resend.dev>   # prueba
NEXT_PUBLIC_APP_URL=https://jreventos-entradas.vercel.app
```

### Paso 6 — Código ✅

- `lib/email/send.ts` + `lib/email/template.ts` + `lib/email/attachments.ts`
- Hook en `approveOrden` (mock + futuro MP)
- Adjuntos inline Resend: **`contentId`** + **`contentType`** (camelCase) · QR en base64 · flyer vía `path`
- `/compra/exito`: **no** muestra QR — solo aviso de mail enviado
- Fallback sin `RESEND_API_KEY`: log `[EMAIL SIMULADO]`

### Paso 7 — Probar

1. `RESEND_API_KEY` en `.env.local` · `npm run dev`
2. `/comprar` → tu Gmail → simular pago exitoso
3. Revisar bandeja (y spam) · QR escaneable en scanner
4. Misma compra no debe duplicar mail (idempotencia)

Guía oficial: https://resend.com/docs/send-with-nextjs

---

## Email de confirmación — diseño acordado (a implementar)

> **Estado:** ✅ implementado y probado en Gmail móvil (fix contentId jun 2026).

### Objetivo / sensación

El mail no es un texto plano con un QR chico. Es la **confirmación visual del evento**: el comprador debe sentir *“compré para ESTA fiesta, acá está MI entrada, esto muestro en la puerta”*. Debe ser **muy llamativo**, al nivel del flyer de la landing.

### Estructura del mail (HTML)

```
┌─────────────────────────────────────┐
│  [FLYER — banner ancho full-width]  │  ← hero visual (prioridad)
│  [logo]  JR Eventos / organizador   │  ← logo chico junto al nombre
├─────────────────────────────────────┤
│  NOMBRE DEL EVENTO (grande, bold)   │
│  Sábado 20 de junio · 20:00 hs      │  ← mismo formatFecha que web
│  Lugar · [Ver en mapa] si mapsUrl   │
├─────────────────────────────────────┤
│  Hola {compradorNombre},            │
│  Confirmamos tu compra: X entrada(s)│
├─────────────────────────────────────┤
│  ┌─ Entrada 1 de 3 ─────────────┐   │  ← repetir por cada ticket
│  │     [ QR GRANDE en card      │   │
│  │       blanca, centrado ]     │   │
│  └──────────────────────────────┘   │
│  Presentá este QR en la entrada     │
├─────────────────────────────────────┤
│  Guardá este mail · Dudas → WhatsApp│
└─────────────────────────────────────┘
```

### Reglas de contenido

| Elemento | Regla |
|----------|--------|
| **Flyer** | Banner arriba (`evento.flyerUrl`) — **prioridad visual** sobre solo logo |
| **Logo** | Chico bajo o sobre el flyer (`evento.logoUrl`) |
| **Nombre evento** | Grande, mismo nombre que la web |
| **Fecha/hora** | `Sábado … · HH:mm hs` (Argentina) |
| **Lugar + mapa** | `evento.lugar` + link si `mapsUrl` |
| **Comprador** | Nombre + cantidad de entradas |
| **QR** | **Uno por ticket** — grande, fondo blanco, card con borde; `colorPrimario` del evento en acentos |
| **Varias entradas** | Una card por QR: “Entrada 2 de 3”, etc. |
| **Footer** | “Guardá este mail”, contacto organizador |

### Snapshot al comprar (anti-bugs)

Guardar en la **orden** (o campos JSON) al `approveOrden`:

- `evento_nombre`, `evento_fecha`, `evento_lugar`, `evento_maps_url`
- `evento_logo_url`, `evento_flyer_url`
- `evento_color_primario`, `organizador_nombre`

Así el mail histórico no cambia si el admin edita el evento después.

### Técnico (implementación futura)

| Pieza | Archivo / nota |
|-------|----------------|
| QR PNG | `lib/qr/generate.ts` → `generateQrBuffer(ticketId)` |
| Envío | `lib/email/send.ts` (nuevo) · Resend API |
| Hook | Tras tickets creados en `approveOrden` (mock + MP) |
| Idempotencia | `ordenes.email_sent_at` — migración SQL |
| Imágenes mail | Flyer/logo como URL pública (Supabase Storage o `/public`) |
| Fallback | Sin `RESEND_API_KEY` → log `[EMAIL SIMULADO]` |

### Asunto del mail (sugerido)

`Tu entrada — {nombre evento} · {fecha corta}`

Ej: `Tu entrada — Fiesta de Promo · 20 jun`

### Prueba visual

1. Compra simulada con **tu Gmail**
2. Mail debe verse bien en **Gmail móvil** (donde mostrarán el QR en puerta)
3. Escanear QR del mail en `/scanner` → verde
4. 3 entradas → 3 cards QR en el mismo mail

### Preferencia visual acordada

**Flyer grande arriba** + logo secundario (no mail minimalista solo con logo).

---

## Plan viernes 12 → lunes 15 (tarde)

### Viernes 12 — Bloque 1: UI y organizador ✅

**Gestión (paralelo):**
- [ ] Access Token MP **test** del hijo (guardar en `.env.local`, nunca en Git)
- [ ] API key Resend
- [ ] Definir `ADMIN_PIN` y `SCANNER_PIN` fuertes

**Código:**
- [x] Supabase Storage + upload logo/flyer desde admin (botón Subir + preview)
- [x] Link **Admin** en landing/footer
- [x] Botón **Scanner** en header del panel admin
- [x] Título/metadata pestaña → **"JR Eventos"**
- [x] Feedback claro en reembolso y baja de entrada
- [x] Campo Google Maps en admin (`mapsUrl`)
- [x] Formato fecha landing: `Sábado 20 de junio · 20:00 hs` (`lib/utils.ts` → `formatFecha`)
- [x] Push GitHub + deploy Vercel

**Pendiente manual (antes de usar upload):**
- [ ] Ejecutar `supabase/storage.sql` en Supabase SQL Editor (bucket `eventos`)

---

### Sábado 13 — Resend + reinicio + estados ✅

- [x] Resend en Vercel + migración `email_sent_at`
- [x] Mail con flyer + QR (fix Gmail contentId)
- [x] `/compra/exito` sin QR en pantalla
- [x] Reiniciar ventas + estados + Abrir venta + Cerrar evento
- [x] Migración `evento_estado.sql` (correr en Supabase si falta)

---

### Domingo 14 — Historial + PINs ✅

- [x] Pestaña **Historial** + detalle compradores/entradas
- [x] **Crear nuevo evento** (sin activo, borrador, copiar branding)
- [x] Botón **Staff** en landing
- [x] **PINs en Supabase** — cambiar desde Seguridad, invalidar sesión
- [x] Migración `app_pins.sql` en Supabase
- [x] Deploy `5050c7f` en Vercel

---

### Mercado Pago ✅ (madrugada lun 15)

- [x] App "JR Eventos Entradas" · Checkout Pro
- [x] Credenciales productivas activas
- [x] `MP_ACCESS_TOKEN` productivo en Vercel + **redeploy**
- [x] Webhook `/api/webhook-mp` (panel MP prueba + productivo)
- [x] Compra real probada ($1.000 test) → mail QR → acreditación MP cuenta hijo
- [x] Reembolso API MP en código (probar desde admin antes del 20)
- [ ] Scanner con QR de prueba (verde + amarillo re-escaneo)
- [ ] Compra 3 entradas → 3 QRs (opcional)

---

### Lunes 15 — plan del día (tarde, según jefe)

**Estado al mediodía:** MP OK · evento en **borrador** · precio prueba $1.000 · venta real objetivo **$8.000**.

| # | Tarea | Quién / cuándo |
|---|--------|----------------|
| 1 | Escanear QR de prueba en `/scanner` | Dev |
| 2 | **Reiniciar ventas** (borrador, confirmar `REINICIAR`) | Dev |
| 3 | Admin → Apariencia → **precio $8.000** + flyer coherente | Dev |
| 4 | **PINs fuertes** en Seguridad (admin + scanner) | Dev |
| 5 | `APP_MODE=production` en Vercel (opcional recomendado) | Dev |
| 6 | **Demo al jefe** — compra real chica o walkthrough admin/scanner | Tarde |
| 7 | Si jefe aprueba → **Abrir venta** (borrador → venta) | Tras OK jefe |
| 8 | Avisar jefe: comisión MP ~4% · plata tarjeta puede liberar **después** del 20 | Demo |

**No hacer hasta que jefe diga:** Abrir venta pública (bloquea Reiniciar).

**Entre 16–19 jun:** solo pruebas menores — no features grandes.

---

### Cierre producción (lun 15 tarde)

- [x] Token MP producción · 1 compra real probada
- [ ] Scanner prueba + Reiniciar ventas
- [ ] Precio $8.000 guardado
- [ ] PIN fuerte + `APP_MODE=production`
- [ ] Reembolso MP probado desde admin (opcional, recupera plata test)
- [ ] Demo al jefe · **Abrir venta** si aprueba

---

## Checklist "listo lunes tarde"

```
[x] Compro 1 entrada con MP productivo → plata en cuenta del hijo (prueba $1.000)
[x] Me llega mail con logo y QR
[x] Simulación de pago NO visible en producción (MP redirect)
[ ] Escaneo QR prueba → verde; repito → amarillo
[ ] Reiniciar ventas + precio $8.000 en admin
[ ] /admin con PIN nuevo (no 1234)
[ ] Demo al jefe → Abrir venta si aprueba
[ ] Compro 3 entradas → 3 QRs (opcional)
[ ] Reembolso desde admin → QR inválido (opcional, probar API MP)
[ ] Subo flyer y logo con botón si hace falta actualizar precio visual
```

---

## Variables Vercel (producción — domingo/lunes)

```
APP_MODE=production
ADMIN_PIN=********          # fallback si app_pins vacía; opcional tras migrar PINs
SCANNER_PIN=********        # fallback si app_pins vacía
MP_ACCESS_TOKEN=********          # productivo (activo 15 jun) · redeploy al cambiar
RESEND_API_KEY=********
RESEND_FROM=Entradas <...@...>
NEXT_PUBLIC_APP_URL=https://jreventos-entradas.vercel.app
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

**No** subir `.env.local` a GitHub.

---

## Fases (referencia)

- **A Mock** ✅
- **B Supabase** ✅ (Storage + upload en admin)
- **C MP + Resend** ✅ — MP productivo probado · ops lun 15 tarde pendiente
- **D Post-evento** — dominio propio, Supabase Auth opcional, Checkout Bricks opcional

---

## Fase A — Checklist

- [x] Next.js 14 + TypeScript + Tailwind
- [x] Mock DB + seed evento
- [x] Landing + footer
- [x] /comprar + simulador pago
- [x] QR + /compra/exito (múltiples entradas = múltiples QR)
- [x] /scanner + /api/verificar (atómico en Supabase)
- [x] /admin: stats, listas, bajas, reembolso DB, branding
- [x] Pruebas en celu / Vercel

---

## Fase B — Checklist

- [x] Proyecto Supabase `paginaqr-eventos`
- [x] Schema (`supabase/schema.sql`) + Realtime
- [x] `.env.local` + `npm run verify:supabase`
- [x] Capa `lib/db` auto Supabase/mock
- [x] Admin Realtime (contadores sin F5)
- [x] Flyer en `public/flyer.jpeg` + evento promo en DB
- [x] Fix caché landing (`force-dynamic`, no-store)
- [x] Simulación de pago funciona sin MP (`canSimulatePayment`)
- [x] Campo **fecha/hora** en admin (formato 24 h Argentina)
- [x] Supabase Storage + upload logo/flyer desde admin

---

## Fase C — Checklist (meta lun 15)

- [x] Resend — mail flyer + QR + `email_sent_at`
- [x] Reiniciar ventas (solo borrador) + estados evento
- [x] Historial — pestaña admin · eventos finalizados · stats + compradores + entradas
- [x] Crear nuevo evento desde admin
- [x] Botón Staff en nav del hero → /admin
- [x] PINs en Supabase — cambiar desde Seguridad (sin Vercel)
- [x] Mercado Pago Checkout Pro + webhook `/api/webhook-mp`
- [x] Reembolso vía API MP desde admin (código listo · probar en admin)
- [x] MP token producción + compra real de prueba
- [ ] Snapshot branding al comprar (opcional)
- [ ] Cambiar PINs de prueba en prod + `APP_MODE=production`

---

## Vercel — Checklist

- [x] Proyecto conectado a GitHub
- [x] Variables Supabase en producción
- [x] Deploy producción
- [x] Dominio `jreventos-entradas.vercel.app`
- [x] Build OK
- [x] Título pestaña → "JR Eventos"
- [x] Variables Resend en producción
- [x] Variable `MP_ACCESS_TOKEN` (productivo)
- [ ] PINs fuertes guardados en Supabase (desde Seguridad)
- [ ] Dominio propio (opcional, post-evento)

---

## Admin — Apariencia

- [x] Nombre evento, precio, capacidad, lugar, organizador
- [x] Fecha y hora (24 h, Argentina)
- [x] Colores, descripción, contacto, footer
- [x] URL flyer / logo (manual — reemplazar por upload)
- [x] Upload imágenes (botón Subir)
- [x] Google Maps (`mapsUrl`)
- [x] Formato fecha evento en landing (`Sábado … · HH:mm hs`)

---

## Pendiente opcional (post Bloque 1)

- [x] Link **Staff** en nav del hero → `/admin`
- [ ] Verificar precio **$8.000** en admin vs flyer (prueba fue $1.000)

---

## Qué falta — resumen para próxima sesión (lun 15 tarde)

| Prioridad | Bloque | Tareas |
|-----------|--------|--------|
| 1 | **Ops hoy** | Scanner prueba · Reiniciar · precio $8k · PINs · demo jefe |
| 2 | **Go live** | **Abrir venta** cuando diga el jefe (borrador → venta) |
| 3 | **Opcional** | Reembolso MP test · 3 entradas · snapshot branding · dominio propio |

**Ciclo actual (borrador):** Scanner QR prueba → Reiniciar → precio 8000 → esperar jefe → Abrir venta

**Antes de venta real al público:** PINs fuertes · precio $8.000 · MP productivo OK ✅

---
## Cómo probar el flujo (MP productivo — borrador)

1. `/comprar` → formulario → redirect Mercado Pago → tarjeta **real**
2. `/compra/exito` → “QR enviado al mail” (QR **solo** en Gmail)
3. `/scanner` → escanear QR → verde → re-escanear → amarillo
4. Admin → **Reiniciar ventas** (`REINICIAR`) mientras esté en borrador
5. Admin → reembolsar (opcional) → scanner → rojo "cancelada"

**Nota:** Con `MP_ACCESS_TOKEN` en Vercel no hay simulación. **Abrir venta** bloquea Reiniciar.

---

## Scripts útiles

```bash
npm run dev              # local (0.0.0.0 para celu en WiFi)
npm run verify:supabase  # chequear conexión DB
npm run update:evento    # actualizar evento demo en Supabase
```

---

## Cómo continuar en un nuevo chat

1. Leer este archivo — **Estado actual**, **Plan lun 15 tarde**, **MP productivo**
2. Meta: **demo jefe hoy tarde** · evento **vie 20**
3. Evento en **borrador** hasta que jefe diga **Abrir venta**
4. Pendiente: scanner prueba · Reiniciar · precio **$8.000** · PINs · opcional reembolso test
5. Deploy actual: `a965f26`+ · MP en `1de2524`
6. **Redeploy Vercel** siempre que cambies `MP_ACCESS_TOKEN`
