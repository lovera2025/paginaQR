-- PaginaQR — Schema Supabase (multi-fiesta + tipos de entrada)
-- Ejecutar en SQL Editor del proyecto Supabase nuevo

-- ─── Tablas ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS eventos (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE,
  nombre TEXT NOT NULL,
  subtitulo TEXT NOT NULL DEFAULT '',
  dj TEXT NOT NULL DEFAULT '',
  fecha TIMESTAMPTZ NOT NULL,
  precio NUMERIC(10,2) NOT NULL,
  capacidad INT NOT NULL,
  activo BOOLEAN DEFAULT true,
  estado TEXT NOT NULL DEFAULT 'borrador'
    CHECK (estado IN ('borrador', 'venta', 'pausado', 'finalizado')),
  logo_url TEXT DEFAULT '',
  flyer_url TEXT DEFAULT '',
  color_primario TEXT DEFAULT '#ff006e',
  color_secundario TEXT DEFAULT '#8338ec',
  descripcion TEXT DEFAULT '',
  lugar TEXT DEFAULT '',
  maps_url TEXT DEFAULT '',
  contacto_whatsapp TEXT DEFAULT '',
  contacto_email TEXT DEFAULT '',
  contacto_instagram TEXT DEFAULT '',
  texto_footer TEXT DEFAULT '',
  organizador_nombre TEXT DEFAULT '',
  mensaje_postergado TEXT DEFAULT '',
  mensaje_proximamente TEXT DEFAULT '',
  proximamente BOOLEAN NOT NULL DEFAULT false,
  venta_abre TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tipos_entrada (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id TEXT NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  beneficios TEXT[] NOT NULL DEFAULT '{}',
  precio NUMERIC(10,2) NOT NULL CHECK (precio > 0),
  cupo INT CHECK (cupo IS NULL OR cupo > 0),
  venta_desde TIMESTAMPTZ,
  venta_hasta TIMESTAMPTZ,
  estilo TEXT NOT NULL DEFAULT 'general'
    CHECK (estilo IN ('anticipada', 'general', 'vip', 'custom')),
  color_acento TEXT NOT NULL DEFAULT '',
  activo BOOLEAN NOT NULL DEFAULT true,
  orden INT NOT NULL DEFAULT 0,
  proximamente BOOLEAN NOT NULL DEFAULT false,
  mostrar_precio_previo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ordenes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id TEXT NOT NULL REFERENCES eventos(id),
  tipo_entrada_id UUID REFERENCES tipos_entrada(id) ON DELETE SET NULL,
  tipo_nombre TEXT NOT NULL DEFAULT 'General',
  precio_unitario NUMERIC(10,2),
  mp_payment_id TEXT UNIQUE,
  payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('mp', 'talo')),
  comprador_nombre TEXT NOT NULL,
  comprador_email TEXT NOT NULL,
  cantidad INT NOT NULL CHECK (cantidad > 0 AND cantidad <= 10),
  monto_total NUMERIC(10,2) NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'aprobado', 'rechazado', 'reembolsado')),
  email_sent_at TIMESTAMPTZ,
  modo_pago TEXT CHECK (modo_pago IS NULL OR modo_pago IN ('simulado', 'sandbox', 'produccion')),
  monto_reembolsado NUMERIC(10,2) NOT NULL DEFAULT 0,
  problema TEXT CHECK (problema IS NULL OR problema IN ('pago_sin_cupo', 'pago_doble')),
  comprador_dni TEXT,
  comprador_nacimiento DATE,
  pagos_talo TEXT[] NOT NULL DEFAULT '{}',
  monto_recibido NUMERIC,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ordenes_dni ON ordenes(comprador_dni) WHERE comprador_dni IS NOT NULL;

CREATE TABLE IF NOT EXISTS tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orden_id UUID NOT NULL REFERENCES ordenes(id) ON DELETE CASCADE,
  evento_id TEXT NOT NULL REFERENCES eventos(id),
  tipo_entrada_id UUID REFERENCES tipos_entrada(id) ON DELETE SET NULL,
  tipo_nombre TEXT NOT NULL DEFAULT 'General',
  estilo TEXT NOT NULL DEFAULT 'general',
  comprador_nombre TEXT NOT NULL,
  comprador_email TEXT NOT NULL,
  numero_entrada INT NOT NULL,
  total_entradas INT NOT NULL,
  usado BOOLEAN DEFAULT false,
  cancelado BOOLEAN DEFAULT false,
  usado_at TIMESTAMPTZ,
  cancelado_at TIMESTAMPTZ,
  motivo_cancelacion TEXT,
  reembolsado BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activity_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo TEXT NOT NULL CHECK (tipo IN ('venta', 'ingreso', 'baja', 'reembolso', 'pago')),
  mensaje TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_pins (
  id TEXT PRIMARY KEY DEFAULT 'default',
  admin_pin TEXT NOT NULL,
  scanner_pin TEXT NOT NULL,
  pin_revision INT NOT NULL DEFAULT 1,
  -- Revisión propia de la puerta: cambiar solo el PIN de puerta no saca al organizador.
  scanner_revision INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_payments (
  id TEXT PRIMARY KEY DEFAULT 'default',
  talo_user_id TEXT NOT NULL DEFAULT '',
  talo_client_id TEXT NOT NULL DEFAULT '',
  talo_client_secret TEXT NOT NULL DEFAULT '',
  environment TEXT NOT NULL DEFAULT 'production'
    CHECK (environment IN ('sandbox', 'production')),
  mp_access_token TEXT NOT NULL DEFAULT '',
  mp_environment TEXT NOT NULL DEFAULT 'production'
    CHECK (mp_environment IN ('sandbox', 'production')),
  talo_enabled BOOLEAN NOT NULL DEFAULT true,
  mp_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_branding (
  id TEXT PRIMARY KEY DEFAULT 'default',
  nombre TEXT NOT NULL DEFAULT 'Junior Eventos',
  logo_url TEXT NOT NULL DEFAULT '',
  tagline TEXT NOT NULL DEFAULT 'Recepciones de egresados · Promo 2026',
  contacto_whatsapp TEXT NOT NULL DEFAULT '',
  contacto_instagram TEXT NOT NULL DEFAULT 'junior_eventos_ok',
  contacto_email TEXT NOT NULL DEFAULT '',
  texto_footer TEXT NOT NULL DEFAULT 'Entradas personales con QR. Cada QR vale una sola vez.',
  color_primario TEXT NOT NULL DEFAULT '#d4a853',
  color_secundario TEXT NOT NULL DEFAULT '#050508',
  politica_anulacion TEXT NOT NULL DEFAULT '¿Te arrepentiste? Escribinos por WhatsApp dentro de las 4 horas de la compra y te devolvemos el dinero. Pasado ese plazo no hay devolución.',
  -- Pausa de toda la página pública. La web solo la lee; se cambia acá (2026_12_pausa_pagina.sql).
  pagina_pausada BOOLEAN NOT NULL DEFAULT false,
  pausa_mensaje TEXT NOT NULL DEFAULT '',
  -- Con la página pausada, tampoco se entra al panel (2026_12_panel_cerrado.sql).
  panel_cerrado BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ─── Índices ──────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_tipos_evento ON tipos_entrada(evento_id);
CREATE INDEX IF NOT EXISTS idx_ordenes_tipo ON ordenes(tipo_entrada_id);
CREATE INDEX IF NOT EXISTS idx_tickets_tipo ON tickets(tipo_entrada_id);
CREATE INDEX IF NOT EXISTS idx_eventos_estado ON eventos(estado);

CREATE INDEX IF NOT EXISTS idx_tickets_evento ON tickets(evento_id);
CREATE INDEX IF NOT EXISTS idx_tickets_orden ON tickets(orden_id);
CREATE INDEX IF NOT EXISTS idx_tickets_estado ON tickets(cancelado, usado);
CREATE INDEX IF NOT EXISTS idx_ordenes_estado ON ordenes(estado);
CREATE INDEX IF NOT EXISTS idx_ordenes_evento ON ordenes(evento_id);
CREATE INDEX IF NOT EXISTS idx_ordenes_evento_estado_fecha ON ordenes(evento_id, estado, created_at);

-- ─── Datos iniciales ──────────────────────────────────────────────────────
-- Las fiestas se cargan con supabase/seeds/recepciones_2026.sql (o desde el admin).
INSERT INTO app_branding (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- ─── RLS ──────────────────────────────────────────────────────────────────

ALTER TABLE eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE ordenes ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE tipos_entrada ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_branding ENABLE ROW LEVEL SECURITY;
-- PINs y credenciales de pago: solo el servidor (service_role). Sin políticas para anon.
ALTER TABLE app_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_payments ENABLE ROW LEVEL SECURITY;

-- Público: solo leer fiestas publicadas
CREATE POLICY "eventos_public_read" ON eventos
  FOR SELECT USING (estado IN ('venta', 'pausado'));

-- Todo lo demás: solo service_role (API server-side)
-- No crear políticas de anon/authenticated para ordenes, tickets, activity_log

-- ─── Realtime ─────────────────────────────────────────────────────────────

ALTER PUBLICATION supabase_realtime ADD TABLE eventos;
ALTER PUBLICATION supabase_realtime ADD TABLE ordenes;
ALTER PUBLICATION supabase_realtime ADD TABLE tickets;
ALTER PUBLICATION supabase_realtime ADD TABLE activity_log;
ALTER PUBLICATION supabase_realtime ADD TABLE tipos_entrada;

-- ─── Guardar un pago de Talo sin pisar los anteriores ─────────────────────
-- Agrega el id a pagos_talo de forma atómica (aunque la compra ya no esté pendiente, para no perderlo)
-- y lo deja como pago actual solo si la compra sigue pendiente. Devuelve el estado de la compra.
CREATE OR REPLACE FUNCTION agregar_pago_talo(p_orden UUID, p_pago TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_estado TEXT;
BEGIN
  UPDATE ordenes
  SET pagos_talo = CASE WHEN p_pago = ANY(pagos_talo) THEN pagos_talo ELSE array_append(pagos_talo, p_pago) END,
      mp_payment_id = CASE WHEN estado = 'pendiente' THEN p_pago ELSE mp_payment_id END,
      payment_method = CASE WHEN estado = 'pendiente' THEN 'talo' ELSE payment_method END
  WHERE id = p_orden
  RETURNING estado INTO v_estado;
  RETURN v_estado;
END;
$$;
REVOKE ALL ON FUNCTION agregar_pago_talo(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION agregar_pago_talo(UUID, TEXT) TO service_role;

-- ─── Tope de "Recuperar mis entradas" por DNI (vale para todas las instancias) ─
CREATE TABLE IF NOT EXISTS recuperar_intentos (
  id BIGSERIAL PRIMARY KEY,
  dni TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_recuperar_intentos_dni ON recuperar_intentos(dni, created_at);
ALTER TABLE recuperar_intentos ENABLE ROW LEVEL SECURITY;

-- ─── Una entrada por número dentro de cada compra ─────────────────────────
-- Si se pierde la respuesta al emitir y se reintenta, no se duplican las entradas.
CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_orden_numero ON tickets(orden_id, numero_entrada);

-- ═══ Caja de oficina (igual que supabase/migrations/2026_12_oficina.sql) ═══

-- ─── Cajas: cada persona que atiende abre la suya ───────────────────────────
CREATE TABLE IF NOT EXISTS cajas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evento_id TEXT NOT NULL REFERENCES eventos(id),
  nombre TEXT NOT NULL CHECK (length(btrim(nombre)) > 0),
  uso TEXT NOT NULL DEFAULT 'ambas' CHECK (uso IN ('entregar', 'vender', 'ambas')),
  abierta_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrada_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_cajas_evento ON cajas(evento_id, abierta_at);
-- No puede haber dos cajas abiertas con el mismo nombre en la misma fiesta.
CREATE UNIQUE INDEX IF NOT EXISTS idx_cajas_nombre_abierta ON cajas(evento_id, nombre) WHERE cerrada_at IS NULL;
-- Solo el servidor (service_role): sin políticas para la clave pública.
ALTER TABLE cajas ENABLE ROW LEVEL SECURITY;

-- ─── De dónde salió cada compra y qué número de talonario tiene cada entrada ─
ALTER TABLE ordenes ADD COLUMN IF NOT EXISTS origen TEXT NOT NULL DEFAULT 'web'
  CHECK (origen IN ('web', 'contrato', 'mostrador'));
-- Una entrega junta hasta una compra por tipo de entrada (las une este id).
ALTER TABLE ordenes ADD COLUMN IF NOT EXISTS entrega_id UUID;
ALTER TABLE ordenes ADD COLUMN IF NOT EXISTS caja_id UUID REFERENCES cajas(id);
CREATE INDEX IF NOT EXISTS idx_ordenes_entrega ON ordenes(entrega_id) WHERE entrega_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ordenes_caja ON ordenes(caja_id) WHERE caja_id IS NOT NULL;

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS talonario INT CHECK (talonario IS NULL OR talonario > 0);
-- Caja que devolvió la plata al anular (puede no ser la que la vendió).
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS anulada_caja_id UUID REFERENCES cajas(id);
CREATE INDEX IF NOT EXISTS idx_tickets_anulada_caja ON tickets(anulada_caja_id) WHERE anulada_caja_id IS NOT NULL;
-- Un número de talonario existe una sola vez por tipo y fiesta. Al anular la entrada, queda libre.
CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_talonario ON tickets(evento_id, tipo_nombre, talonario)
  WHERE talonario IS NOT NULL AND cancelado IS NOT TRUE;

-- ─── PIN de oficina (vacío = todavía no se creó, nadie entra con él) ─────────
ALTER TABLE app_pins ADD COLUMN IF NOT EXISTS oficina_pin TEXT NOT NULL DEFAULT '';
ALTER TABLE app_pins ADD COLUMN IF NOT EXISTS oficina_revision INT NOT NULL DEFAULT 1;

-- ─── ¿Algún número de esos ya se usó? ────────────────────────────────────────
-- p_lineas: [{ "tipo": "Bonificada", "desde": 32, "cantidad": 4 }, …]. Devuelve el primero ocupado o NULL.
CREATE OR REPLACE FUNCTION talonario_ocupado(p_evento TEXT, p_lineas JSONB, p_excepto UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'tipo', t.tipo_nombre,
    'numero', t.talonario,
    'nombre', t.comprador_nombre,
    'siguiente', (
      SELECT max(x.talonario) + 1 FROM tickets x
      WHERE x.evento_id = p_evento AND x.tipo_nombre = t.tipo_nombre
        AND x.talonario IS NOT NULL AND x.cancelado IS NOT TRUE
    )
  )
  FROM jsonb_to_recordset(p_lineas) AS l(tipo TEXT, desde INT, cantidad INT)
  JOIN tickets t
    ON t.evento_id = p_evento
   AND t.tipo_nombre = l.tipo
   AND t.talonario BETWEEN l.desde AND l.desde + l.cantidad - 1
   AND t.cancelado IS NOT TRUE
   AND (p_excepto IS NULL OR t.id <> p_excepto)
  ORDER BY t.tipo_nombre, t.talonario
  LIMIT 1;
$$;

-- ─── Generar una entrega: todo o nada ────────────────────────────────────────
-- * exige una caja abierta hoy y que sirva para eso (entregar o vender);
-- * crea una compra aprobada por tipo y una entrada (un QR único) por número;
-- * si otra caja usó un número en el mismo momento, no crea nada y dice cuál y a quién se le dio;
-- * p_entrega lo inventa la pantalla: un doble clic o un reintento no duplica.
CREATE OR REPLACE FUNCTION emitir_entrega_oficina(
  p_entrega UUID,
  p_caja UUID,
  p_origen TEXT,
  p_nombre TEXT,
  p_lineas JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_caja cajas%ROWTYPE;
  v_evento eventos%ROWTYPE;
  v_linea RECORD;
  v_orden UUID;
  v_ocupado JSONB;
  v_total NUMERIC := 0;
  v_detalle TEXT := '';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_entrega::text, 0));
  IF EXISTS (SELECT 1 FROM ordenes WHERE entrega_id = p_entrega) THEN
    RETURN jsonb_build_object('ok', true, 'nueva', false);
  END IF;

  -- FOR SHARE: la caja no se puede cerrar en el medio.
  SELECT * INTO v_caja FROM cajas WHERE id = p_caja FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'caja_no_existe');
  END IF;
  IF v_caja.cerrada_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'caja_cerrada');
  END IF;
  IF (v_caja.abierta_at AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
     <> (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date THEN
    RETURN jsonb_build_object('error', 'caja_de_otro_dia');
  END IF;
  IF p_origen NOT IN ('contrato', 'mostrador')
     OR (v_caja.uso = 'entregar' AND p_origen <> 'contrato')
     OR (v_caja.uso = 'vender' AND p_origen <> 'mostrador') THEN
    RETURN jsonb_build_object('error', 'caja_uso');
  END IF;

  SELECT * INTO v_evento FROM eventos WHERE id = v_caja.evento_id;
  IF v_evento.estado = 'finalizado' THEN
    RETURN jsonb_build_object('error', 'fiesta_finalizada');
  END IF;

  v_ocupado := talonario_ocupado(v_caja.evento_id, p_lineas);
  IF v_ocupado IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'numero_repetido', 'conflicto', v_ocupado);
  END IF;

  BEGIN
    FOR v_linea IN
      SELECT * FROM jsonb_to_recordset(p_lineas) AS l(tipo TEXT, estilo TEXT, desde INT, cantidad INT, precio NUMERIC)
    LOOP
      INSERT INTO ordenes (
        evento_id, tipo_nombre, precio_unitario, comprador_nombre, comprador_email,
        cantidad, monto_total, estado, modo_pago, origen, entrega_id, caja_id
      ) VALUES (
        v_caja.evento_id, v_linea.tipo, v_linea.precio, p_nombre, '',
        v_linea.cantidad, v_linea.precio * v_linea.cantidad, 'aprobado', 'produccion', p_origen, p_entrega, p_caja
      ) RETURNING id INTO v_orden;

      INSERT INTO tickets (
        orden_id, evento_id, tipo_nombre, estilo, comprador_nombre, comprador_email,
        numero_entrada, total_entradas, talonario
      )
      SELECT v_orden, v_caja.evento_id, v_linea.tipo, v_linea.estilo, p_nombre, '',
             n, v_linea.cantidad, v_linea.desde + n - 1
      FROM generate_series(1, v_linea.cantidad) AS n;

      v_total := v_total + v_linea.precio * v_linea.cantidad;
      v_detalle := v_detalle || CASE WHEN v_detalle = '' THEN '' ELSE ' + ' END
        || format('%s × %s (N° %s a %s)', v_linea.cantidad, v_linea.tipo, v_linea.desde, v_linea.desde + v_linea.cantidad - 1);
    END LOOP;
  EXCEPTION WHEN unique_violation THEN
    -- Otra caja confirmó el mismo número en este instante: acá no quedó nada creado.
    RETURN jsonb_build_object(
      'error', 'numero_repetido',
      'conflicto', talonario_ocupado(v_caja.evento_id, p_lineas)
    );
  END;

  IF v_detalle = '' THEN
    RETURN jsonb_build_object('error', 'sin_entradas');
  END IF;

  INSERT INTO activity_log (tipo, mensaje) VALUES (
    'venta',
    format('Oficina %s · caja %s · %s: %s, %s, $%s',
      v_evento.slug, v_caja.nombre,
      CASE WHEN p_origen = 'contrato' THEN 'entrega' ELSE 'venta' END,
      p_nombre, v_detalle, trim(to_char(v_total, 'FM999G999G990')))
  );
  RETURN jsonb_build_object('ok', true, 'nueva', true);
END;
$$;

-- ─── Corregir el número de una entrada ya entregada (el QR no cambia) ────────
CREATE OR REPLACE FUNCTION corregir_talonario(p_ticket UUID, p_numero INT)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_ticket tickets%ROWTYPE;
  v_lineas JSONB;
  v_ocupado JSONB;
BEGIN
  SELECT * INTO v_ticket FROM tickets WHERE id = p_ticket FOR UPDATE;
  IF NOT FOUND OR v_ticket.talonario IS NULL THEN
    RETURN jsonb_build_object('error', 'no_existe');
  END IF;
  IF v_ticket.cancelado IS TRUE THEN
    RETURN jsonb_build_object('error', 'anulada');
  END IF;
  IF v_ticket.talonario = p_numero THEN
    RETURN jsonb_build_object('ok', true, 'anterior', p_numero);
  END IF;

  v_lineas := jsonb_build_array(jsonb_build_object('tipo', v_ticket.tipo_nombre, 'desde', p_numero, 'cantidad', 1));
  v_ocupado := talonario_ocupado(v_ticket.evento_id, v_lineas, p_ticket);
  IF v_ocupado IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'numero_repetido', 'conflicto', v_ocupado);
  END IF;

  BEGIN
    UPDATE tickets SET talonario = p_numero WHERE id = p_ticket;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object(
      'error', 'numero_repetido',
      'conflicto', talonario_ocupado(v_ticket.evento_id, v_lineas, p_ticket)
    );
  END;

  INSERT INTO activity_log (tipo, mensaje) VALUES (
    'venta',
    format('Talonario corregido %s: %s · %s N° %s → N° %s',
      (SELECT slug FROM eventos WHERE id = v_ticket.evento_id),
      v_ticket.comprador_nombre, v_ticket.tipo_nombre, v_ticket.talonario, p_numero)
  );
  RETURN jsonb_build_object('ok', true, 'anterior', v_ticket.talonario);
END;
$$;

-- ─── Lo que cada caja consulta cada 3 segundos (respuesta chica) ─────────────
-- `version` cambia cuando algo cambió: recién ahí la pantalla vuelve a pedir el historial.
CREATE OR REPLACE FUNCTION estado_oficina(p_evento TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'version', md5(
      coalesce((
        SELECT string_agg(concat_ws(',', id, talonario, cancelado, usado), ';' ORDER BY id)
        FROM tickets WHERE evento_id = p_evento AND talonario IS NOT NULL
      ), '')
      || '|' ||
      coalesce((
        SELECT string_agg(concat_ws(',', id, cerrada_at), ';' ORDER BY id) FROM cajas WHERE evento_id = p_evento
      ), '')
    ),
    'siguientes', coalesce((
      SELECT jsonb_object_agg(s.tipo_nombre, s.siguiente)
      FROM (
        SELECT tipo_nombre, max(talonario) + 1 AS siguiente
        FROM tickets
        WHERE evento_id = p_evento AND talonario IS NOT NULL AND cancelado IS NOT TRUE
        GROUP BY tipo_nombre
      ) s
    ), '{}'::jsonb),
    'cajas', coalesce((
      SELECT jsonb_agg(to_jsonb(c) ORDER BY c.abierta_at)
      FROM cajas c WHERE c.evento_id = p_evento AND c.cerrada_at IS NULL
    ), '[]'::jsonb)
  );
$$;

-- Solo el servidor puede llamarlas (la clave pública, que va en el navegador, no).
REVOKE ALL ON FUNCTION talonario_ocupado(TEXT, JSONB, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION emitir_entrega_oficina(UUID, UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION corregir_talonario(UUID, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION estado_oficina(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION talonario_ocupado(TEXT, JSONB, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION emitir_entrega_oficina(UUID, UUID, TEXT, TEXT, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION corregir_talonario(UUID, INT) TO service_role;
GRANT EXECUTE ON FUNCTION estado_oficina(TEXT) TO service_role;
