#!/usr/bin/env node
/**
 * Descarga FFmpeg estático (release b6.1.1 de eugeneware/ffmpeg-static)
 * hacia src-tauri/binaries/ con el nombre exacto de sidecar que espera Tauri v2.
 *
 * Uso:
 *   node scripts/download-ffmpeg.mjs [--target <triple>] [--force] [--help]
 */

import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "src-tauri", "binaries");

const RELEASE_TAG = "b6.1.1";
const BASE_URL = `https://github.com/eugeneware/ffmpeg-static/releases/download/${RELEASE_TAG}`;
const MIN_VALID_BYTES = 10 * 1024 * 1024; // 10 MB

const TARGETS = {
  "aarch64-apple-darwin": {
    url: `${BASE_URL}/ffmpeg-darwin-arm64.gz`,
    fileName: "ffmpeg-aarch64-apple-darwin",
    executable: true,
  },
  "x86_64-apple-darwin": {
    url: `${BASE_URL}/ffmpeg-darwin-x64.gz`,
    fileName: "ffmpeg-x86_64-apple-darwin",
    executable: true,
  },
  "x86_64-pc-windows-msvc": {
    url: `${BASE_URL}/ffmpeg-win32-x64.gz`,
    fileName: "ffmpeg-x86_64-pc-windows-msvc.exe",
    executable: false,
  },
  "x86_64-unknown-linux-gnu": {
    url: `${BASE_URL}/ffmpeg-linux-x64.gz`,
    fileName: "ffmpeg-x86_64-unknown-linux-gnu",
    executable: true,
  },
};

function printHelp() {
  console.log(`Uso: node scripts/download-ffmpeg.mjs [--target <triple>] [--force] [--help]

Descarga el binario estático de FFmpeg (${RELEASE_TAG}) para empaquetarlo como
sidecar de Tauri v2 en src-tauri/binaries/.

Targets soportados:
  - aarch64-apple-darwin     (macOS Apple Silicon M1-M4)
  - x86_64-apple-darwin      (macOS Intel)
  - x86_64-pc-windows-msvc   (Windows 64-bit)
  - x86_64-unknown-linux-gnu (Linux 64-bit)

Si se omite --target, se detecta automáticamente según el sistema actual.
`);
}

function detectHostTarget() {
  if (process.platform === "darwin") {
    return process.arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
  }
  if (process.platform === "win32" && process.arch === "x64") {
    return "x86_64-pc-windows-msvc";
  }
  if (process.platform === "linux" && process.arch === "x64") {
    return "x86_64-unknown-linux-gnu";
  }
  throw new Error(
    `Plataforma no soportada para descarga automática: ${process.platform} (${process.arch}). Usa --target con uno de: ${Object.keys(TARGETS).join(", ")}.`
  );
}

async function downloadAndExtract(url, destPath, executable) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.tmp`;

  try {
    console.log(`Descargando ${url} ...`);
    const res = await fetch(url, { redirect: "follow" });
    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status} ${res.statusText} al descargar ${url}`);
    }

    const nodeStream = Readable.fromWeb(res.body);
    const gunzip = createGunzip();
    const outStream = fs.createWriteStream(tmpPath);

    await pipeline(nodeStream, gunzip, outStream);

    const { size } = fs.statSync(tmpPath);
    if (size < MIN_VALID_BYTES) {
      throw new Error(
        `El binario descargado parece incompleto (${(size / 1024 / 1024).toFixed(1)} MB < 10 MB).`
      );
    }

    fs.renameSync(tmpPath, destPath);
    if (executable) {
      fs.chmodSync(destPath, 0o755);
    }

    console.log(`OK: ${path.relative(root, destPath)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
    }
    throw err;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return;
  }

  const force = args.includes("--force");
  const targetIdx = args.indexOf("--target");
  let target;
  if (targetIdx !== -1) {
    target = args[targetIdx + 1];
    if (!target) {
      throw new Error("Falta el valor de --target.");
    }
  } else {
    target = detectHostTarget();
  }

  const entry = TARGETS[target];
  if (!entry) {
    throw new Error(
      `Target desconocido: "${target}". Soportados: ${Object.keys(TARGETS).join(", ")}.`
    );
  }

  const destPath = path.join(outDir, entry.fileName);
  if (!force && fs.existsSync(destPath)) {
    const { size } = fs.statSync(destPath);
    if (size >= MIN_VALID_BYTES) {
      if (entry.executable) {
        fs.chmodSync(destPath, 0o755);
      }
      console.log(
        `Ya existe ${path.relative(root, destPath)} (${(size / 1024 / 1024).toFixed(1)} MB). Usa --force para volver a descargar.`
      );
      return;
    }
  }

  await downloadAndExtract(entry.url, destPath, entry.executable);
}

main().catch((err) => {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
});
