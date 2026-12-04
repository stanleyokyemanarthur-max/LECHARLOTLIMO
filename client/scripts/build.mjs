import { readdir, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build, createServer } from "vite";

const clientRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const siteUrl = "https://www.lecharlotlimousine.com";

function getOutputDirectory(args) {
  const index = args.indexOf("--outDir");
  if (index !== -1 && !args[index + 1]) {
    throw new Error("--outDir requires a destination path.");
  }
  return resolve(clientRoot, index === -1 ? "dist" : args[index + 1]);
}

async function assertSafeOutputDirectory(outputDirectory) {
  const projectRelativePath = relative(clientRoot, outputDirectory);
  const isInsideProject =
    projectRelativePath &&
    projectRelativePath !== ".." &&
    !projectRelativePath.startsWith(`..${sep}`);
  const isProjectAncestor =
    relative(outputDirectory, clientRoot) !== ".." &&
    !relative(outputDirectory, clientRoot).startsWith(`..${sep}`);

  if (
    outputDirectory === clientRoot ||
    isProjectAncestor ||
    (isInsideProject && projectRelativePath !== "dist")
  ) {
    throw new Error("Build output must be client/dist or a directory outside the project.");
  }

  try {
    const existingEntries = await readdir(outputDirectory);
    if (existingEntries.length > 0) {
      throw new Error(
        `Refusing to overwrite a non-empty build directory: ${outputDirectory}`,
      );
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function upsertMeta(html, attribute, key, content) {
  const tag = `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`;
  const selector = new RegExp(
    `<meta\\b(?=[^>]*\\b${attribute}=["']${key}["'])[^>]*>`,
    "i",
  );
  return selector.test(html)
    ? html.replace(selector, tag)
    : html.replace("</head>", `  ${tag}\n</head>`);
}

function upsertCanonical(html, canonical) {
  const tag = `<link rel="canonical" href="${escapeHtml(canonical)}" />`;
  const selector = /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/i;
  return selector.test(html)
    ? html.replace(selector, tag)
    : html.replace("</head>", `  ${tag}\n</head>`);
}

export function metadataHtml(template, page) {
  let html = template.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtml(page.title)}</title>`,
  );
  html = upsertCanonical(html, page.canonical);
  html = upsertMeta(html, "name", "description", page.description);
  html = upsertMeta(html, "name", "robots", "index, follow, max-image-preview:large");
  html = upsertMeta(html, "property", "og:title", page.title);
  html = upsertMeta(html, "property", "og:description", page.description);
  html = upsertMeta(html, "property", "og:url", page.canonical);
  html = upsertMeta(html, "property", "og:image", page.imageUrl);
  html = upsertMeta(html, "name", "twitter:card", "summary_large_image");
  html = upsertMeta(html, "name", "twitter:title", page.title);
  html = upsertMeta(html, "name", "twitter:description", page.description);
  html = upsertMeta(html, "name", "twitter:image", page.imageUrl);
  return html;
}

export function createSitemap(paths) {
  const urls = paths
    .map((path) => `  <url><loc>${siteUrl}${path === "/" ? "/" : path}</loc></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export async function writePrerenderedPages(outputDirectory, renderPublicPage, routes) {
  const template = await readFile(resolve(outputDirectory, "index.html"), "utf8");
  const renderYear = new Date().getFullYear();

  for (const page of routes) {
    const markup = renderPublicPage(page.path, renderYear);
    const html = metadataHtml(template, page).replace(
      /<div id="root"><\/div>/,
      `<div id="root" data-render-mode="public" data-render-year="${renderYear}">${markup}</div>`,
    );
    if (html === metadataHtml(template, page)) {
      throw new Error(`Could not inject public render into ${page.path}.`);
    }

    const relativePath =
      page.path === "/" ? "index.html" : `${page.path.slice(1)}.html`;
    const destination = resolve(outputDirectory, relativePath);
    const relativeDestination = relative(outputDirectory, destination);
    if (
      relativeDestination === ".." ||
      relativeDestination.startsWith(`..${sep}`)
    ) {
      throw new Error(`Refusing to write a route outside the output directory.`);
    }
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, html);
  }

  let spaShell = template.replace(
    /<div id="root"><\/div>/,
    '<div id="root"></div>',
  );
  spaShell = upsertMeta(spaShell, "name", "robots", "noindex, nofollow");
  spaShell = spaShell.replace(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/i, "");
  spaShell = spaShell.replace(
    /<script\b(?=[^>]*type=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/gi,
    "",
  );
  spaShell = spaShell.replace(
    /<title>[\s\S]*?<\/title>/i,
    "<title>Le Charlot Limousine | Application</title>",
  );
  await writeFile(resolve(outputDirectory, "spa.html"), spaShell);

  const notFound = `<!doctype html>
<html lang="en-US"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow"><title>Page Not Found | Le Charlot Limousine</title></head>
<body style="margin:0;background:#0b0b0b;color:#fff;font-family:Arial,sans-serif"><main style="max-width:40rem;margin:15vh auto;padding:2rem">
<h1>Page not found</h1><p>The page you requested could not be found.</p><a href="/" style="color:#d4af37">Return to Le Charlot Limousine</a></main></body></html>`;
  await writeFile(resolve(outputDirectory, "404.html"), notFound);
  await writeFile(resolve(outputDirectory, "sitemap.xml"), createSitemap(routes.map(({ path }) => path)));
  await writeFile(
    resolve(outputDirectory, "robots.txt"),
    `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`,
  );
}

async function main() {
  const outputDirectory = getOutputDirectory(process.argv.slice(2));
  await assertSafeOutputDirectory(outputDirectory);
  await build({
    configFile: resolve(clientRoot, "vite.config.js"),
    root: clientRoot,
    build: { outDir: outputDirectory, emptyOutDir: true },
  });

  const viteServer = await createServer({
    configFile: resolve(clientRoot, "vite.config.js"),
    root: clientRoot,
    envDir: false,
    appType: "custom",
    logLevel: "error",
    server: { hmr: false, middlewareMode: true },
  });

  try {
    const [{ renderPublicPage }, { publicPageMetadata }] = await Promise.all([
      viteServer.ssrLoadModule("/src/entry-server.jsx"),
      viteServer.ssrLoadModule("/src/seo/publicRoutes.js"),
    ]);
    await writePrerenderedPages(outputDirectory, renderPublicPage, publicPageMetadata);
  } finally {
    await viteServer.close();
  }

  const generatedFiles = await readdir(outputDirectory, { withFileTypes: true });
  console.log(
    `Built and prerendered ${generatedFiles.length} output entries in ${outputDirectory}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error("Production build and prerender failed.", error);
    process.exitCode = 1;
  });
}
