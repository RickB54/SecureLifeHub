import fs from "fs";
import path from "path";
import zlib from "zlib";
import { execSync } from "child_process";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(extDir, "..");
const distDir = path.join(extDir, "dist");
const releaseDir = path.join(extDir, "release");
const privateAssetsDir = path.join(repoRoot, "private-assets");

// 1. Clean & rebuild extension/dist
fs.rmSync(distDir, { recursive: true, force: true });
fs.rmSync(path.join(extDir, ".parcel-cache"), { recursive: true, force: true });
console.log("[package] Building extension...");
execSync("npm run build", { cwd: extDir, stdio: "inherit" });

// 2. Read manifest version
const manifestPath = path.join(distDir, "manifest.json");
if (!fs.existsSync(manifestPath)) {
  throw new Error("Build failed: extension/dist/manifest.json not found");
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const version = String(manifest.version || "0.0.0").replace(/[^0-9A-Za-z._-]/g, "");
const folderPrefix = `SLH-Extension-v${version}`;
const zipFileName = `${folderPrefix}.zip`;

// 3. Collect clean files from extension/dist (never include .env, .map, or secret files)
const BLOCKED_RE = /(^\.env|\.env\.|\.map$|\.bak$|\.DS_Store$|Thumbs\.db$)/i;
function collectFiles(dir, relBase = "") {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (BLOCKED_RE.test(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, rel));
    } else if (entry.isFile()) {
      out.push({ full, zipPath: `${folderPrefix}/${rel}` });
    }
  }
  return out;
}

const files = collectFiles(distDir);
if (files.length === 0) throw new Error("No files found in extension/dist");

// Guard: verify actual SUPABASE_SERVICE_ROLE_KEY is never in any packaged file
const rootEnvPath = path.join(repoRoot, ".env.local");
if (fs.existsSync(rootEnvPath)) {
  const envText = fs.readFileSync(rootEnvPath, "utf8");
  const m = envText.match(/^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m);
  const svcKey = m ? m[1].trim().replace(/^['"]|['"]$/g, "") : "";
  if (svcKey) {
    for (const f of files) {
      if (f.full.endsWith(".js") || f.full.endsWith(".html") || f.full.endsWith(".json")) {
        const txt = fs.readFileSync(f.full, "utf8");
        if (txt.includes(svcKey)) {
          throw new Error(`SECURITY ABORT: service key detected in ${f.zipPath}`);
        }
      }
    }
  }
}

// 4. Pure-Node standard ZIP creator (CRC32 + Deflate, cross-platform)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { full, zipPath } of entries) {
    const raw = fs.readFileSync(full);
    const compressed = zlib.deflateRawSync(raw, { level: 9 });
    const nameBuf = Buffer.from(zipPath, "utf8");
    const crc = crc32(raw);

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4); // version needed
    localHdr.writeUInt16LE(0, 6); // flags
    localHdr.writeUInt16LE(8, 8); // method: deflate
    localHdr.writeUInt16LE(0, 10); // mod time
    localHdr.writeUInt16LE(0, 12); // mod date
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(compressed.length, 18);
    localHdr.writeUInt32LE(raw.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, compressed);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0, 8);
    centralHdr.writeUInt16LE(8, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(compressed.length, 20);
    centralHdr.writeUInt32LE(raw.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const zipBuffer = createZipBuffer(files);

// 5. Write versioned zip to extension/release/ and authenticated-serving copy to private-assets/
fs.mkdirSync(releaseDir, { recursive: true });
fs.mkdirSync(privateAssetsDir, { recursive: true });

const releaseZipPath = path.join(releaseDir, zipFileName);
const privateZipPath = path.join(privateAssetsDir, "SLH-Extension-latest.zip");
const privateMetaPath = path.join(privateAssetsDir, "extension-meta.json");

fs.writeFileSync(releaseZipPath, zipBuffer);
fs.writeFileSync(privateZipPath, zipBuffer);
fs.writeFileSync(
  privateMetaPath,
  JSON.stringify(
    {
      version,
      fileName: zipFileName,
      sizeBytes: zipBuffer.length,
      fileCount: files.length,
      builtAt: new Date().toISOString(),
    },
    null,
    2
  )
);

console.log(`[package] Created ${releaseZipPath} (${(zipBuffer.length / 1024).toFixed(1)} KB, ${files.length} files)`);
console.log(`[package] Updated authenticated download bundle: ${privateZipPath}`);
