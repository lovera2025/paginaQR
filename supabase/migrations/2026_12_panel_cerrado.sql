-- Cierra también el panel, la oficina, el scanner y el login: no entra nadie, ni con el PIN correcto.
-- Solo vale con la página pausada (pagina_pausada = true). La web no lo puede cambiar: se maneja acá
-- o en Table Editor → app_branding.
--   abrir el panel:   UPDATE app_branding SET panel_cerrado = false WHERE id = 'default';
--   cerrar el panel:  UPDATE app_branding SET panel_cerrado = true  WHERE id = 'default';
ALTER TABLE app_branding
  ADD COLUMN IF NOT EXISTS panel_cerrado BOOLEAN NOT NULL DEFAULT false;
