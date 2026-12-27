#!/usr/bin/env node
/**
 * Sincroniza y actualiza la versión de PandaVoice Studio en:
 *   - package.json
 *   - package-lock.json
 *   - Cargo.toml ([workspace.package])
 *   - src-tauri/tauri.conf.json
 *   - CHANGELOG.md
 *
 * Uso:
 *   node scripts/bump-version.mjs --check [--tag v0.1.0]
 *   node scripts/bump-version.mjs patch|minor|major|X.Y.Z [--dry-run] [--github-output]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const pkgPath = path.join(root, "package.json");
const lockPath = path.join(root, "package-lock.json");
const cargoPath = path.join(root, "Cargo.toml");
const tauriPath = path.join(root, "src-tauri", "tauri.conf.json");
const changelogPath = path.join(root, "CHANGELOG.md");

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function writeJson(p, data) {
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function readCargoWorkspaceVersion(text) {
  const match = text.match(/(\[workspace\.package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m);
  if (!match) {
    throw new Error("No se encontró `version` dentro de [workspace.package] en Cargo.toml");
  }
  return match[2];
}

function replaceCargoWorkspaceVersion(text, nextVersion) {
  const re = /(\[workspace\.package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m;
  if (!re.test(text)) {
    throw new Error("No se pudo actualizar `version` dentro de [workspace.package] en Cargo.toml");
  }
  return text.replace(re, `$1${nextVersion}$3`);
}

function getCurrentVersions() {
  const pkg = readJson(pkgPath);
  const tauri = readJson(tauriPath);
  const cargoText = fs.readFileSync(cargoPath, "utf8");
  return {
    packageJson: String(pkg.version ?? ""),
    cargoToml: readCargoWorkspaceVersion(cargoText),
    tauriConf: String(tauri.version ?? ""),
  };
}

function validateStrictSemver(version, label) {
  if (!SEMVER_RE.test(version)) {
    throw new Error(
      `Versión inválida en ${label}: "${version}". Usa formato estricto X.Y.Z (requerido por instaladores .msi de Windows).`
    );
  }
}

function writeGithubOutput(key, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (outFile) {
    fs.appendFileSync(outFile, `${key}=${value}\n`, "utf8");
  }
}

function computeNextVersion(current, target) {
  if (SEMVER_RE.test(target)) return target;
  const m = current.match(SEMVER_RE);
  if (!m) {
    throw new Error(`La versión actual "${current}" no cumple formato X.Y.Z.`);
  }
  let major = Number(m[1]);
  let minor = Number(m[2]);
  let patch = Number(m[3]);
  switch (target) {
    case "patch":
      patch += 1;
      break;
    case "minor":
      minor += 1;
      patch = 0;
      break;
    case "major":
      major += 1;
      minor = 0;
      patch = 0;
      break;
    default:
      throw new Error(
        `Argumento inválido: "${target}". Usa patch, minor, major o una versión exacta X.Y.Z.`
      );
  }
  return `${major}.${minor}.${patch}`;
}

function updateChangelog(nextVersion) {
  const today = new Date().toISOString().slice(0, 10);
  const heading = `## [v${nextVersion}] - ${today}`;
  const existing = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, "utf8")
    : "# Historial de cambios (Changelog)\n\n";

  if (existing.includes(`## [v${nextVersion}]`)) {
    return false;
  }

  const entry = `${heading}\n\n### Cambios\n- Actualización de versión a v${nextVersion}.\n\n`;
  const firstSection = existing.indexOf("\n## ");
  let updated;
  if (firstSection !== -1) {
    updated = existing.slice(0, firstSection + 1) + entry + existing.slice(firstSection + 1);
  } else {
    updated = existing.trimEnd() + "\n\n" + entry;
  }
  fs.writeFileSync(changelogPath, updated, "utf8");
  return true;
}

function main() {
  const args = process.argv.slice(2);
  const isCheck = args.includes("--check");
  const isDryRun = args.includes("--dry-run");
  const emitGithubOutput = args.includes("--github-output");
  const tagIdx = args.indexOf("--tag");
  const tagArg = tagIdx !== -1 ? args[tagIdx + 1] : null;

  const versions = getCurrentVersions();
  validateStrictSemver(versions.packageJson, "package.json");
  validateStrictSemver(versions.cargoToml, "Cargo.toml");
  validateStrictSemver(versions.tauriConf, "src-tauri/tauri.conf.json");

  if (
    versions.packageJson !== versions.cargoToml ||
    versions.packageJson !== versions.tauriConf
  ) {
    console.error("ERROR: Las versiones no coinciden entre archivos:");
    console.error(`  package.json:            ${versions.packageJson}`);
    console.error(`  Cargo.toml:              ${versions.cargoToml}`);
    console.error(`  src-tauri/tauri.conf.json: ${versions.tauriConf}`);
    process.exit(1);
  }

  const current = versions.packageJson;

  if (isCheck) {
    if (tagArg) {
      const normalizedTag = tagArg.startsWith("v") ? tagArg.slice(1) : tagArg;
      if (normalizedTag !== current) {
        console.error(
          `ERROR: El tag "${tagArg}" no coincide con la versión del proyecto "${current}".`
        );
        process.exit(1);
      }
      console.log(`OK: Versión v${current} coincide en todos los archivos y en el tag ${tagArg}.`);
    } else {
      console.log(`OK: Versión v${current} sincronizada en package.json, Cargo.toml y tauri.conf.json.`);
    }
    if (emitGithubOutput) {
      writeGithubOutput("version", current);
    }
    return;
  }

  const target = args.find((a) => !a.startsWith("--") && a !== tagArg);
  if (!target) {
    console.error(
      "Uso:\n  node scripts/bump-version.mjs --check [--tag vX.Y.Z]\n  node scripts/bump-version.mjs patch|minor|major|X.Y.Z [--dry-run] [--github-output]"
    );
    process.exit(1);
  }

  const next = computeNextVersion(current, target);
  if (next === current) {
    console.log(`La versión ya es v${current}. Sin cambios.`);
    if (emitGithubOutput) {
      writeGithubOutput("new_version", next);
      writeGithubOutput("tag", `v${next}`);
    }
    return;
  }

  console.log(`${isDryRun ? "[DRY RUN] " : ""}Actualizando PandaVoice Studio: v${current} -> v${next}`);

  if (isDryRun) {
    console.log("Archivos que se actualizarían:");
    console.log("  - package.json");
    if (fs.existsSync(lockPath)) console.log("  - package-lock.json");
    console.log("  - Cargo.toml");
    console.log("  - src-tauri/tauri.conf.json");
    console.log("  - CHANGELOG.md");
    return;
  }

  // 1. package.json
  const pkg = readJson(pkgPath);
  pkg.version = next;
  writeJson(pkgPath, pkg);

  // 2. package-lock.json
  if (fs.existsSync(lockPath)) {
    const lock = readJson(lockPath);
    lock.version = next;
    if (lock.packages && lock.packages[""]) {
      lock.packages[""].version = next;
    }
    writeJson(lockPath, lock);
  }

  // 3. Cargo.toml ([workspace.package])
  const cargoText = fs.readFileSync(cargoPath, "utf8");
  fs.writeFileSync(cargoPath, replaceCargoWorkspaceVersion(cargoText, next), "utf8");

  // 4. src-tauri/tauri.conf.json
  const tauri = readJson(tauriPath);
  tauri.version = next;
  writeJson(tauriPath, tauri);

  // 5. CHANGELOG.md
  const changelogUpdated = updateChangelog(next);

  console.log(`Listo: versión actualizada a v${next}${changelogUpdated ? " (+ CHANGELOG.md)" : ""}.`);
  if (emitGithubOutput) {
    writeGithubOutput("new_version", next);
    writeGithubOutput("tag", `v${next}`);
  } else {
    console.log("\nSiguientes pasos para publicar la nueva versión en GitHub:");
    console.log(`  git add -A`);
    console.log(`  git commit -m "chore(release): v${next}"`);
    console.log(`  git tag -a v${next} -m "PandaVoice Studio v${next}"`);
    console.log(`  git push && git push --tags`);
  }
}

main();
