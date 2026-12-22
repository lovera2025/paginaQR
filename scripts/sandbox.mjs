/**
 * Sandbox: la página completa con la base EN MEMORIA, para probar sin tocar nada real.
 *   npm run sandbox            (puerto 3100, o el que se pase: npm run sandbox -- 3200)
 * - Las claves de Supabase y de pagos van VACÍAS (no borradas): así Next no las vuelve a leer de .env.local.
 * - El link de los QR usa la IP de esta compu: se escanean con un celular en la misma WiFi.
 * - Al cerrarlo se borra todo lo generado.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

const puerto = process.argv[2] || process.env.PORT || "3100";

function ipLocal() {
  const candidatas = Object.entries(networkInterfaces())
    .flatMap(([nombre, lista]) => (lista ?? []).map((i) => ({ ...i, nombre })))
    .filter((i) => i.family === "IPv4" && !i.internal && !i.address.startsWith("169.254."));
  const virtual = /virtual|vethernet|wsl|docker|vmware|hyper-v|vpn|tailscale|zerotier/i;
  const puntaje = (i) => (virtual.test(i.nombre) ? 0 : 2) + (/wi-?fi|wlan|ethernet|^en|^eth/i.test(i.nombre) ? 1 : 0);
  return candidatas.sort((a, b) => puntaje(b) - puntaje(a))[0]?.address ?? "localhost";
}

const vacias = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "RESEND_API_KEY",
  "MP_ACCESS_TOKEN",
  "TALO_USER_ID",
  "TALO_CLIENT_ID",
  "TALO_CLIENT_SECRET",
];
const url = `http://${ipLocal()}:${puerto}`;
const env = {
  ...process.env,
  ...Object.fromEntries(vacias.map((k) => [k, ""])),
  APP_MODE: "mock",
  ADMIN_PIN: "1234",
  SCANNER_PIN: "5678",
  NEXT_PUBLIC_APP_URL: url,
  // Carpeta propia: no se pisa con otro servidor ni con la compilación.
  NEXT_DIST_DIR: ".next-sandbox",
  NEXT_TELEMETRY_DISABLED: "1",
};

console.log(`\nSANDBOX (nada de esto es real)\n  En esta compu:       http://localhost:${puerto}/oficina\n  Celular, misma WiFi: ${url}/oficina\n  PIN de organizador: 1234 · PIN de puerta: 5678\n`);
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const hijo = spawn(process.execPath, [next, "dev", "-H", "0.0.0.0", "-p", puerto], {
  stdio: "inherit",
  env,
  // Anda aunque se lo llame desde otra carpeta.
  cwd: fileURLToPath(new URL("..", import.meta.url)),
});
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => hijo.kill(s));
hijo.on("exit", (codigo) => process.exit(codigo ?? 0));
