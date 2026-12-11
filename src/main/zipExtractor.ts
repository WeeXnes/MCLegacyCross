import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { execFileSync } from 'child_process';

/**
 * Pure Node.js cross-platform ZIP & JAR extractor using built-in zlib.
 * Works identically on Windows, Linux, and macOS without requiring external unzip binaries.
 */
export function extractZipArchive(
  zipFilePath: string,
  destinationDir: string,
  options: { skipMetaInf?: boolean; stripTopLevelDir?: boolean } = {}
): void {
  const buf = fs.readFileSync(zipFilePath);
  fs.mkdirSync(destinationDir, { recursive: true });

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const maxCommentLength = 65535;
  const minOffset = Math.max(0, buf.length - 22 - maxCommentLength);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset < 0) {
    throw new Error(`Invalid ZIP archive (EOCD not found): ${zipFilePath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  // First pass: collect entry names to detect common top-level directory if stripTopLevelDir is requested
  const entries: {
    name: string;
    compressionMethod: number;
    compressedSize: number;
    uncompressedSize: number;
    localHeaderOffset: number;
    externalAttrs: number;
  }[] = [];

  let offset = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) {
      break;
    }
    const compressionMethod = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const fileNameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const externalAttrs = buf.readUInt32LE(offset + 38);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);

    const name = buf
      .subarray(offset + 46, offset + 46 + fileNameLen)
      .toString('utf8')
      .replace(/\\/g, '/');

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      externalAttrs,
    });

    offset += 46 + fileNameLen + extraLen + commentLen;
  }

  let commonTopPrefix = '';
  if (options.stripTopLevelDir && entries.length > 0) {
    const firstParts = entries
      .map((e) => e.name.split('/')[0])
      .filter((p) => p.length > 0);
    if (
      firstParts.length > 0 &&
      firstParts.every((p) => p === firstParts[0])
    ) {
      commonTopPrefix = `${firstParts[0]}/`;
    }
  }

  for (const entry of entries) {
    let relName = entry.name;
    if (commonTopPrefix && relName.startsWith(commonTopPrefix)) {
      relName = relName.slice(commonTopPrefix.length);
    }
    if (!relName) continue;

    if (options.skipMetaInf && (relName === 'META-INF' || relName.startsWith('META-INF/'))) {
      continue;
    }

    // Prevent path traversal
    const safeTarget = path.resolve(destinationDir, relName);
    const resolvedBase = path.resolve(destinationDir);
    if (!safeTarget.startsWith(resolvedBase)) {
      continue;
    }

    if (relName.endsWith('/')) {
      fs.mkdirSync(safeTarget, { recursive: true });
      continue;
    }

    const lhOffset = entry.localHeaderOffset;
    if (lhOffset + 30 > buf.length || buf.readUInt32LE(lhOffset) !== 0x04034b50) {
      continue;
    }

    const lhFileNameLen = buf.readUInt16LE(lhOffset + 26);
    const lhExtraLen = buf.readUInt16LE(lhOffset + 28);
    const dataStart = lhOffset + 30 + lhFileNameLen + lhExtraLen;
    const compressedSlice = buf.subarray(dataStart, dataStart + entry.compressedSize);

    let fileData: Buffer;
    if (entry.compressionMethod === 0) {
      fileData = compressedSlice;
    } else if (entry.compressionMethod === 8) {
      fileData = zlib.inflateRawSync(compressedSlice);
    } else {
      continue;
    }

    fs.mkdirSync(path.dirname(safeTarget), { recursive: true });
    fs.writeFileSync(safeTarget, fileData);

    // When extracting native JARs (skipMetaInf: true), also place nested .dylib/.jnilib/.dll/.so at root of destinationDir
    if (
      options.skipMetaInf &&
      relName.includes('/') &&
      /\.(dylib|jnilib|dll|so)$/i.test(relName)
    ) {
      const flatTarget = path.join(destinationDir, path.basename(relName));
      fs.writeFileSync(flatTarget, fileData);
      if (process.platform !== 'win32') {
        try {
          fs.chmodSync(flatTarget, 0o755);
        } catch {
          // Ignore
        }
      }
    }

    // Preserve executable bit on Unix
    if (process.platform !== 'win32') {
      const unixMode = (entry.externalAttrs >>> 16) & 0o777;
      if (unixMode & 0o111 || safeTarget.endsWith('/java') || safeTarget.includes('/bin/')) {
        try {
          fs.chmodSync(safeTarget, unixMode || 0o755);
        } catch {
          // Ignore chmod error
        }
      }
    }
  }
}

/**
 * Extracts a .tar.gz or .zip runtime archive on Windows, Linux, and macOS.
 */
export function extractRuntimeArchive(archivePath: string, targetDir: string): void {
  fs.mkdirSync(targetDir, { recursive: true });
  if (archivePath.toLowerCase().endsWith('.zip')) {
    extractZipArchive(archivePath, targetDir, { stripTopLevelDir: true });
  } else {
    execFileSync('tar', ['-xzf', archivePath, '--strip-components=1', '-C', targetDir]);
  }
}

/**
 * Reads a single file entry from a ZIP/JAR archive into memory.
 * Returns null if the entry does not exist or uses an unsupported compression method.
 */
export function readZipEntry(zipFilePath: string, entryName: string): Buffer | null {
  const buf = fs.readFileSync(zipFilePath);
  const wanted = entryName.replace(/^\/+/, '');

  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(`Invalid ZIP archive (EOCD not found): ${zipFilePath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let offset = buf.readUInt32LE(eocdOffset + 16);
  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) {
      break;
    }
    const compressionMethod = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const fileNameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + fileNameLen).toString('utf8');
    offset += 46 + fileNameLen + extraLen + commentLen;

    if (name !== wanted) continue;

    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
    const lhFileNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhFileNameLen + lhExtraLen;
    const data = buf.subarray(dataStart, dataStart + compressedSize);
    if (compressionMethod === 0) return Buffer.from(data);
    if (compressionMethod === 8) return zlib.inflateRawSync(data);
    return null;
  }
  return null;
}
