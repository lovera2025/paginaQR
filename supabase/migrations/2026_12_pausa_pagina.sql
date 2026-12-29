-- Pausa de toda la página pública ("Página no disponible hasta próximo aviso").
-- La web solo lee estas columnas: no hay botón ni ruta que las cambie, así nadie la reactiva con un PIN.
-- Se cambian acá o en Table Editor → app_branding:
--   pausar:     UPDATE app_branding SET pagina_pausada = true  WHERE id = 'default';
--   reactivar:  UPDATE app_branding SET pagina_pausada = false WHERE id = 'default';
--   otro texto: UPDATE app_branding SET pausa_mensaje = 'Volvemos en marzo.' WHERE id = 'default';
ALTER TABLE app_branding
  ADD COLUMN IF NOT EXISTS pagina_pausada BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pausa_mensaje TEXT NOT NULL DEFAULT '';
