import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DownloadProgress, VersionDetails } from '../shared/types';
import {
  evaluateRules,
  getMojangArch,
  getMojangOS,
  getNativeClassifierForLibrary,
  isModernNativeLibraryForOS,
  mavenCoordinateToRelativePath,
} from './platform';
import { LauncherLogger } from './logger';
import { extractZipArchive } from './zipExtractor';

export class DownloadService {
  private static instance: DownloadService;
  private isCancelled = false;

  public static get shared(): DownloadService {
    if (!DownloadService.instance) {
      DownloadService.instance = new DownloadService();
    }
    return DownloadService.instance;
  }

  public cancel(): void {
    this.isCancelled = true;
    LauncherLogger.shared.log('Download operation cancelled by user.', 'WARN');
  }

  public calculateSHA1(filePath: string): string | null {
    if (!fs.existsSync(filePath)) return null;
    try {
      const buf = fs.readFileSync(filePath);
      return crypto.createHash('sha1').update(buf).digest('hex');
    } catch {
      return null;
    }
  }

  public async downloadFile(
    url: string,
    destinationPath: string,
    expectedSHA1?: string,
    expectedSize?: number
  ): Promise<void> {
    if (fs.existsSync(destinationPath)) {
      if (expectedSHA1) {
        const localSHA1 = this.calculateSHA1(destinationPath);
        if (localSHA1 && localSHA1.toLowerCase() === expectedSHA1.toLowerCase()) {
          return;
        }
      } else if (expectedSize) {
        try {
          const stat = fs.statSync(destinationPath);
          if (stat.size === expectedSize) return;
        } catch {
          // Re-download
        }
      } else {
        return;
      }
    }

    fs.mkdirSync(path.dirname(destinationPath), { recursive: true });

    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts) {
      attempts++;
      if (this.isCancelled) {
        throw new Error('Download cancelled');
      }

      try {
        const resp = await fetch(url, {
          headers: { 'User-Agent': 'MCLegacy/1.6.89' },
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status} for ${url}`);
        }
        const arrayBuf = await resp.arrayBuffer();
        const buf = Buffer.from(arrayBuf);

        if (expectedSHA1) {
          const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
          if (sha1.toLowerCase() !== expectedSHA1.toLowerCase()) {
            throw new Error(
              `SHA-1 mismatch for ${path.basename(destinationPath)}: expected ${expectedSHA1}, got ${sha1}`
            );
          }
        }

        const tempPath = `${destinationPath}.tmp-${process.pid}`;
        fs.writeFileSync(tempPath, buf);
        fs.renameSync(tempPath, destinationPath);
        return;
      } catch (err: any) {
        if (attempts >= maxAttempts || this.isCancelled) {
          throw err;
        }
        LauncherLogger.shared.log(
          `Retry ${attempts}/${maxAttempts} for ${path.basename(destinationPath)}: ${err?.message}`,
          'WARN'
        );
        await new Promise((r) => setTimeout(r, 400 * attempts));
      }
    }
  }

  public async prepareInstallationGameFiles(
    details: VersionDetails,
    gameDir: string,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<void> {
    this.isCancelled = false;
    const mojangOS = getMojangOS();
    const mojangArch = getMojangArch();

    const filesToDownload: {
      url: string;
      dest: string;
      sha1?: string;
      size?: number;
    }[] = [];

    // 1. Client JAR (and parent inheritsFrom JAR if using Fabric/Quilt)
    if (details.downloads?.client?.url) {
      const clientInfo = details.downloads.client;
      const versionJar = path.join(gameDir, 'versions', details.id, `${details.id}.jar`);
      filesToDownload.push({
        url: clientInfo.url,
        dest: versionJar,
        sha1: clientInfo.sha1,
        size: clientInfo.size,
      });

      if (details.inheritsFrom) {
        const parentJar = path.join(
          gameDir,
          'versions',
          details.inheritsFrom,
          `${details.inheritsFrom}.jar`
        );
        filesToDownload.push({
          url: clientInfo.url,
          dest: parentJar,
          sha1: clientInfo.sha1,
          size: clientInfo.size,
        });
      }
    }

    // 2. Asset Index JSON
    if (details.assetIndex?.url) {
      const indexDest = path.join(
        gameDir,
        'assets',
        'indexes',
        `${details.assetIndex.id}.json`
      );
      filesToDownload.push({
        url: details.assetIndex.url,
        dest: indexDest,
        sha1: details.assetIndex.sha1,
        size: details.assetIndex.size,
      });
    }

    // 3. Libraries & Native Classifiers for current OS/Arch
    const librariesDir = path.join(gameDir, 'libraries');
    for (const lib of details.libraries || []) {
      if (!evaluateRules(lib.rules, mojangOS, mojangArch)) {
        continue;
      }

      const relPath =
        lib.downloads?.artifact?.path || mavenCoordinateToRelativePath(lib.name);
      const dest = path.join(librariesDir, ...relPath.split('/'));

      if (lib.downloads?.artifact?.url) {
        filesToDownload.push({
          url: lib.downloads.artifact.url,
          dest,
          sha1: lib.downloads.artifact.sha1,
          size: lib.downloads.artifact.size,
        });
      } else if (lib.url) {
        const baseUrl = lib.url.replace(/\/+$/, '');
        filesToDownload.push({
          url: `${baseUrl}/${relPath}`,
          dest,
        });
      }

      // Legacy native classifier JARs (e.g., natives-windows, natives-linux, natives-osx)
      const classifier = getNativeClassifierForLibrary(lib, mojangOS, mojangArch);
      if (classifier && lib.downloads?.classifiers?.[classifier]?.url) {
        const classInfo = lib.downloads.classifiers[classifier];
        const nativeRel =
          classInfo.path || mavenCoordinateToRelativePath(`${lib.name}:${classifier}`);
        const nativeDest = path.join(librariesDir, ...nativeRel.split('/'));
        filesToDownload.push({
          url: classInfo.url!,
          dest: nativeDest,
          sha1: classInfo.sha1,
          size: classInfo.size,
        });
      }
    }

    const totalItems = filesToDownload.length;
    const totalBytes = filesToDownload.reduce((acc, f) => acc + (f.size || 250000), 0);
    let completedItems = 0;
    let bytesDownloaded = 0;

    LauncherLogger.shared.log(
      `Verifying ${totalItems} game files for ${details.id} on ${mojangOS} (${mojangArch})...`,
      'INFO'
    );

    for (const item of filesToDownload) {
      if (this.isCancelled) {
        throw new Error('Download cancelled');
      }
      const itemName = path.basename(item.dest);
      onProgress?.({
        currentItem: itemName,
        completedItems,
        totalItems,
        bytesDownloaded,
        totalBytes,
        fraction: totalItems > 0 ? completedItems / totalItems : 0,
      });

      try {
        await this.downloadFile(item.url, item.dest, item.sha1, item.size);
      } catch (err: any) {
        LauncherLogger.shared.log(
          `Warning downloading ${itemName}: ${err?.message}`,
          'WARN'
        );
      }

      completedItems++;
      bytesDownloaded += item.size || 250000;
    }

    // 4. Extract native libraries (.dll, .so, .dylib, .jnilib) into versions/<id>/natives
    this.extractNatives(details, gameDir);

    onProgress?.({
      currentItem: 'Done',
      completedItems: totalItems,
      totalItems,
      bytesDownloaded: totalBytes,
      totalBytes,
      fraction: 1.0,
    });

    LauncherLogger.shared.log(
      `Game files verified and native libraries unpacked for ${details.id}.`,
      'INFO'
    );
  }

  public extractNatives(details: VersionDetails, gameDir: string): void {
    const mojangOS = getMojangOS();
    const mojangArch = getMojangArch();
    const nativesDir = path.join(gameDir, 'versions', details.id, 'natives');
    fs.mkdirSync(nativesDir, { recursive: true });

    const librariesDir = path.join(gameDir, 'libraries');

    for (const lib of details.libraries || []) {
      if (!evaluateRules(lib.rules, mojangOS, mojangArch)) {
        continue;
      }

      // 1. Legacy classifiers
      const classifier = getNativeClassifierForLibrary(lib, mojangOS, mojangArch);
      if (classifier && lib.downloads?.classifiers?.[classifier]) {
        const classInfo = lib.downloads.classifiers[classifier];
        const relPath =
          classInfo.path || mavenCoordinateToRelativePath(`${lib.name}:${classifier}`);
        const jarFile = path.join(librariesDir, ...relPath.split('/'));
        if (fs.existsSync(jarFile)) {
          try {
            extractZipArchive(jarFile, nativesDir, { skipMetaInf: true });
          } catch (err: any) {
            LauncherLogger.shared.log(
              `Failed extracting native JAR ${path.basename(jarFile)}: ${err?.message}`,
              'WARN'
            );
          }
        }
      }

      // 2. Modern LWJGL 3 native artifacts (natives-windows, natives-linux, natives-macos)
      if (isModernNativeLibraryForOS(lib.name, mojangOS, mojangArch)) {
        const relPath =
          lib.downloads?.artifact?.path || mavenCoordinateToRelativePath(lib.name);
        const jarFile = path.join(librariesDir, ...relPath.split('/'));
        if (fs.existsSync(jarFile)) {
          try {
            extractZipArchive(jarFile, nativesDir, { skipMetaInf: true });
          } catch (err: any) {
            LauncherLogger.shared.log(
              `Failed extracting modern native JAR ${path.basename(jarFile)}: ${err?.message}`,
              'WARN'
            );
          }
        }
      }
    }
  }
}
