-- Puerta: verificar una entrada en un solo viaje a la base (29 nov 2026).
-- Antes el scanner hacía ~5 consultas seguidas por cada QR. Ahora una sola función:
--   * marca la entrada como usada de forma atómica, solo si es de esa fiesta, no se usó y no está anulada
--     (si dos celulares escanean a la vez, gana uno solo);
--   * si no la pudo marcar, dice por qué: no existe, es de otra fiesta (y NO la gasta), está anulada o ya entró;
--   * devuelve la entrada, la fiesta (nombre, fecha, predio), si la compra fue de prueba y la hora del servidor;
--   * anota el ingreso en Actividad.
CREATE OR REPLACE FUNCTION verificar_entrada(p_ticket UUID, p_evento TEXT DEFAULT NULL, p_manual BOOLEAN DEFAULT false)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_ticket tickets%ROWTYPE;
  v_evento eventos%ROWTYPE;
  v_modo TEXT;
  v_status TEXT;
BEGIN
  UPDATE tickets
  SET usado = true, usado_at = now()
  WHERE id = p_ticket
    AND (p_evento IS NULL OR evento_id = p_evento)
    AND usado IS NOT TRUE
    AND cancelado IS NOT TRUE
  RETURNING * INTO v_ticket;

  IF FOUND THEN
    v_status := 'valido';
  ELSE
    SELECT * INTO v_ticket FROM tickets WHERE id = p_ticket;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('status', 'invalido', 'ahora', now());
    END IF;
    IF p_evento IS NOT NULL AND v_ticket.evento_id <> p_evento THEN
      v_status := 'otro_evento';
    ELSIF v_ticket.cancelado IS TRUE THEN
      v_status := 'cancelada';
    ELSE
      v_status := 'usada';
    END IF;
  END IF;

  SELECT * INTO v_evento FROM eventos WHERE id = v_ticket.evento_id;
  SELECT modo_pago INTO v_modo FROM ordenes WHERE id = v_ticket.orden_id;

  IF v_status = 'valido' THEN
    INSERT INTO activity_log (tipo, mensaje)
    VALUES (
      'ingreso',
      format(
        '%s %s: %s · %s (%s/%s)',
        CASE WHEN p_manual THEN 'Ingreso manual' ELSE 'Ingreso' END,
        coalesce(v_evento.slug, ''),
        v_ticket.comprador_nombre,
        coalesce(nullif(v_ticket.tipo_nombre, ''), 'General'),
        v_ticket.numero_entrada,
        v_ticket.total_entradas
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'status', v_status,
    'ticket', to_jsonb(v_ticket),
    'evento_nombre', v_evento.nombre,
    'evento_fecha', v_evento.fecha,
    'evento_lugar', v_evento.lugar,
    'modo_pago', v_modo,
    'ahora', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION verificar_entrada(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION verificar_entrada(UUID, TEXT, BOOLEAN) TO service_role;
