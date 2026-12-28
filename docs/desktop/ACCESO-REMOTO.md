# Tus datos en el celular y una copia en Drive

La carpeta de Campus vive en tu Mac. Para verla desde otro lado, Tailscale; para no perderla,
una copia. Son dos cosas distintas: Drive no es la carpeta de trabajo.

## Desde el celular, con Tailscale

`campus-serve` es la misma app servida en `127.0.0.1:4815`. Solo escucha en la propia máquina;
el que la acerca a tus otros equipos es `tailscale serve`, con HTTPS y solo dentro de tu red.

1. En Tailscale, activá MagicDNS y HTTPS. El nombre de tu Mac queda como
   `mi-mac.tu-red.ts.net`.
2. En la Mac:

   ```sh
   CAMPUS_VAULT_ALLOWED_ORIGINS=https://mi-mac.tu-red.ts.net \
   CAMPUS_VAULT_ALLOWED_ROOTS="$HOME/Documents/Campus" \
     node desktop/scripts/desktop.mjs serve
   ```

3. En otra terminal:

   ```sh
   /Applications/Tailscale.app/Contents/MacOS/Tailscale serve --bg 4815
   ```

4. Abrí `https://mi-mac.tu-red.ts.net` en el celular y elegí la carpeta.

Para cortarlo: `Tailscale serve reset`.

- **Quien esté en tu red de Tailscale ve la carpeta** y puede usar tus agentes. No lo hagas en
  una red compartida, y nunca con `tailscale funnel`, que lo publica en internet.
- La Mac tiene que estar prendida y despierta.
- Sin `CAMPUS_VAULT_ALLOWED_ORIGINS` la app no carga: el servidor no atiende un nombre que no
  conoce, y responde 421 con "Campus no conoce este nombre. Agregalo en
  CAMPUS_VAULT_ALLOWED_ORIGINS."

Verificado: el servidor acepta el origen configurado (200) y rechaza otro (403). **No** se probó
con un celular real.

## Copia en Drive

Con Google Drive para escritorio instalado, una copia nueva por día:

```sh
pnpm vault:backup backup "$HOME/Documents/Campus" \
  "$HOME/Library/CloudStorage/GoogleDrive-<cuenta>/My Drive/Campus/$(date +%F)"
```

Cada copia lleva un manifiesto con SHA-256 y se restaura con `pnpm vault:backup restore`
(ver [BACKUPS.md](../BACKUPS.md)). Cerrá Campus antes: la copia no es una foto instantánea.

No pongas la carpeta de trabajo adentro de Drive. Drive reemplaza archivos por su cuenta mientras
la app escribe, y ahí aparecen los duplicados y los conflictos.

Todavía no es automático: el comando se corre a mano o desde un recordatorio propio.
