-- Caja de oficina (21 dic 2026): entregar y vender entradas con QR y número de talonario.
-- Solo AGREGA cosas: no cambia ni borra compras, entradas ni fiestas. Se puede correr más de una vez.
-- Correr ANTES de publicar la página nueva (usa estas columnas para contar el cupo online).

BEGIN;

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

COMMIT;
