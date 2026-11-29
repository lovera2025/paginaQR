-- PIN de puerta con revisión propia (29 nov 2026).
-- Cambiar solo el PIN de puerta cierra las sesiones de la puerta y deja adentro al organizador.
-- Arranca igual que pin_revision: las sesiones abiertas siguen valiendo.
ALTER TABLE app_pins ADD COLUMN IF NOT EXISTS scanner_revision INT NOT NULL DEFAULT 1;
UPDATE app_pins SET scanner_revision = pin_revision WHERE scanner_revision IS DISTINCT FROM pin_revision;
