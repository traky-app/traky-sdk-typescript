import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Publica el release de GitHub del tag calculado por el pipeline.
 * El repositorio privado responde 404 si el token no tiene acceso.
 */

function normalizeToken(raw) {
  return String(raw ?? "")
    .trim()
    .replace(/^Bearer\s+/i, "")
    .replace(/^['"]|['"]$/g, "");
}

function netrcPath() {
  const home = String(process.env.HOME ?? "").trim() || homedir();
  return join(home, ".netrc");
}

function tokenFromNetrc(login, password) {
  const user = normalizeToken(login);
  const pass = normalizeToken(password);
  if (pass === "x-oauth-basic") return user;
  if (user === "x-access-token" || user === "x-oauth-basic") return pass;
  return pass || user;
}

function readNetrcToken(machine = "github.com") {
  try {
    const text = readFileSync(netrcPath(), "utf8");
    const lines = text.split(/\r?\n/);
    let inMachine = false;
    let login = "";
    let password = "";
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts[0] === "machine") {
        if (inMachine) break;
        inMachine = parts[1] === machine;
        continue;
      }
      if (!inMachine) continue;
      if (parts[0] === "login" && parts[1]) login = parts[1];
      if (parts[0] === "password" && parts[1]) password = parts[1];
    }
    return tokenFromNetrc(login, password);
  } catch {
    return "";
  }
}

function repoPath() {
  const owner = String(process.env.CI_REPO_OWNER ?? "").trim();
  const name = String(process.env.CI_REPO_NAME ?? "")
    .trim()
    .replace(/\.git$/i, "");
  if (owner && name) return `${owner}/${name}`;
  return String(process.env.CI_REPO ?? "")
    .trim()
    .replace(/\.git$/i, "");
}

function headersFor(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "traky-woodpecker",
  };
}

async function githubFetch(token, path, init = {}) {
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      ...headersFor(token),
      ...(init.headers ?? {}),
    },
  });
}

async function resolveToken(repo) {
  const candidates = [
    ["github_token", normalizeToken(process.env.GITHUB_TOKEN)],
    ["netrc", readNetrcToken()],
  ].filter(([, token]) => token);

  for (const [source, token] of candidates) {
    const response = await githubFetch(token, `/repos/${repo}`);
    if (response.ok) {
      console.log(`API GitHub autenticada con ${source}`);
      return token;
    }
    console.error(
      `github ${source} no pudo leer ${repo}: HTTP ${response.status}`,
    );
  }

  throw new Error(
    `Ningún token pudo acceder a ${repo}. El repositorio es privado y GitHub responde 404 si el token no tiene acceso.`,
  );
}

export async function publishGithubRelease() {
  const repo = repoPath();
  const tag = String(process.env.TRAKY_GIT_TAG ?? "").trim();
  const version = String(process.env.TRAKY_VERSION ?? "").trim();
  const channel = String(process.env.TRAKY_CHANNEL ?? "").trim();
  const build = String(process.env.TRAKY_BUILD_NUMBER ?? "").trim();
  const sha = String(process.env.CI_COMMIT_SHA ?? "").trim();
  const product =
    String(process.env.TRAKY_RELEASE_NAME ?? "").trim() ||
    String(process.env.CI_REPO_NAME ?? "").trim() ||
    "Traky";

  if (!repo || !tag || !sha) {
    throw new Error("Faltan datos para publicar el release de GitHub");
  }

  const token = await resolveToken(repo);
  const existing = await githubFetch(token, `/repos/${repo}/releases/tags/${tag}`);
  if (existing.ok) {
    console.log(`El release ${tag} ya existe`);
    return;
  }
  if (existing.status !== 404) {
    throw new Error(
      `No se pudo consultar el release ${tag}: HTTP ${existing.status}`,
    );
  }

  const channelLabel = channel === "developer" ? "dev" : "prod";
  const created = await githubFetch(token, `/repos/${repo}/releases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tag_name: tag,
      target_commitish: sha,
      name: tag,
      body: `${product} ${version} · ${channelLabel} · build ${build}`,
      draft: false,
      prerelease: channel === "developer",
      make_latest: channel === "production" ? "true" : "false",
    }),
  });

  if (created.ok) {
    console.log(`Release ${tag} publicado en GitHub`);
    return;
  }

  const detail = await created.text();
  const accepted = created.headers.get("x-accepted-github-permissions") ?? "";
  throw new Error(
    [
      `No se pudo crear el release ${tag}: HTTP ${created.status}`,
      accepted ? `Permisos aceptados: ${accepted}` : "",
      detail,
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

function isCli() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (isCli()) {
  publishGithubRelease().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
