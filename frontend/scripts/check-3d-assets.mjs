import { error, log } from 'node:console';
import process from 'node:process';

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("public/models");
const files = (await readdir(root)).filter((name) => name.toLowerCase().endsWith(".glb"));
const limits = new Map([["garment.glb", 900_000], ["body.glb", 100_000], ["tshirt-hanger.glb", 900_000], ["human-body.glb", 100_000]]);
let failed = false;
for (const name of files) {
  const bytes = await readFile(path.join(root, name));
  if (bytes.toString("ascii", 0, 4) !== "glTF") throw new Error(`${name}: invalid GLB magic`);
  const version = bytes.readUInt32LE(4);
  const declaredLength = bytes.readUInt32LE(8);
  if (version !== 2 || declaredLength !== bytes.length) throw new Error(`${name}: invalid GLB header`);
  let offset = 12;
  let document;
  while (offset < bytes.length) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    if (type === 0x4e4f534a) document = JSON.parse(bytes.toString("utf8", offset, offset + length).trim());
    offset += length;
  }
  if (!document) throw new Error(`${name}: missing JSON chunk`);
  const extensions = document.extensionsUsed ?? [];
  const required = document.extensionsRequired ?? [];
  if (!extensions.includes("EXT_meshopt_compression") || !required.includes("EXT_meshopt_compression")) {
    error(`FAIL ${name}: Meshopt compression is not declared as required`);
    failed = true;
  }
  const limit = limits.get(name);
  if (limit && bytes.length > limit) {
    error(`FAIL ${name}: ${bytes.length} bytes exceeds ${limit}-byte budget`);
    failed = true;
  }
  log(`${failed ? "CHECK" : "PASS"} ${name}: ${bytes.length.toLocaleString()} bytes; meshes=${document.meshes?.length ?? 0}; textures=${document.textures?.length ?? 0}; Meshopt=yes`);
}
if (!files.length) throw new Error("No GLB assets found in public/models");
if (failed) process.exitCode = 1;


