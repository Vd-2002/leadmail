import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(frontendDir, "..");

// Construct tokens dynamically so this script does not match itself.
const FORBIDDEN_PATTERNS = [
  new RegExp("web" + "rix", "i"),
  new RegExp("websites\\s+that\\s+convert", "i"),
  new RegExp("\\b" + "vr" + "aj", "i"),
  new RegExp("dar" + "ji", "i"),
];

const IGNORE_DIRS = new Set([
  "node_modules",
  "venv",
  ".venv",
  ".next",
  "__pycache__",
  ".git",
]);

const TEXT_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".md",
  ".txt",
  ".json",
  ".css",
  ".yml",
  ".yaml",
]);

function shouldScanFile(filePath) {
  const base = path.basename(filePath);
  if (base === "package-lock.json") return false;
  if (base.startsWith(".env")) return true;
  return TEXT_EXTENSIONS.has(path.extname(base).toLowerCase());
}

function collectFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, out);
    } else if (entry.isFile() && shouldScanFile(full)) {
      out.push(full);
    }
  }
  return out;
}

const scanRoots = [frontendDir];
const backendDir = path.join(repoRoot, "backend");
if (fs.existsSync(backendDir)) scanRoots.push(backendDir);

const files = scanRoots.flatMap((root) => collectFiles(root));
const readme = path.join(repoRoot, "README.md");
if (fs.existsSync(readme)) files.push(readme);

const violations = [];
for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(line)) {
        violations.push(`${path.relative(repoRoot, file)}:${idx + 1}: ${line.trim()}`);
      }
    }
  });
}

if (violations.length > 0) {
  console.error("BUILD FAILED: Hardcoded brand strings found in repository:");
  for (const v of violations) console.error(" - " + v);
  process.exit(1);
}

console.log(`Brand-isolation check passed (${files.length} files scanned).`);
