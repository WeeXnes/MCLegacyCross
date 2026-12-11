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

interface DownloadTask {
  url: string;
  dest: string;
  sha1?: string;
  size?: number;
}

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

  public isFileCached(
    destinationPath: string,
    expectedSHA1?: string,
    expectedSize?: number,
    fastSizeCheckOnly = false
  ): boolean {
    if (!fs.existsSync(destinationPath)) return false;
    try {
      const stat = fs.statSync(destinationPath);
      if (expectedSize !== undefined && stat.size !== expectedSize) {
        return false;
      }
      if (!fastSizeCheckOnly && expectedSHA1) {
        const localSHA1 = this.calculateSHA1(destinationPath);
        return Boolean(
          localSHA1 && localSHA1.toLowerCase() === expectedSHA1.toLowerCase()
        );
      }
      return stat.size > 0;
    } catch {
      return false;
    }
  }

  public async downloadFile(
    url: string,
    destinationPath: string,
    expectedSHA1?: string,
    expectedSize?: number,
    fastSizeCheckOnly = false
  ): Promise<void> {
    if (
      this.isFileCached(
        destinationPath,
        expectedSHA1,
        expectedSize,
        fastSizeCheckOnly
      )
    ) {
      return;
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
              `SHA-1 mismatch for ${path.basename(
                destinationPath
              )}: expected ${expectedSHA1}, got ${sha1}`
            );
          }
        }

        const tempPath = `${destinationPath}.tmp-${process.pid}-${Math.random()
          .toString(36)
          .slice(2, 8)}`;
        fs.writeFileSync(tempPath, buf);
        fs.renameSync(tempPath, destinationPath);
        return;
      } catch (err: any) {
        if (attempts >= maxAttempts || this.isCancelled) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 300 * attempts));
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

    const coreTasks: DownloadTask[] = [];

    // 1. Client JAR (and parent inheritsFrom JAR if using Fabric/Quilt)
    if (details.downloads?.client?.url) {
      const clientInfo = details.downloads.client;
      // Forge profiles point at the vanilla jar ("jar": "1.8.9") instead of their own copy
      const jarId = details.jar || details.id;
      const versionJar = path.join(gameDir, 'versions', jarId, `${jarId}.jar`);
      coreTasks.push({
        url: clientInfo.url,
        dest: versionJar,
        sha1: clientInfo.sha1,
        size: clientInfo.size,
      });

      if (details.inheritsFrom && details.inheritsFrom !== jarId) {
        const parentJar = path.join(
          gameDir,
          'versions',
          details.inheritsFrom,
          `${details.inheritsFrom}.jar`
        );
        coreTasks.push({
          url: clientInfo.url,
          dest: parentJar,
          sha1: clientInfo.sha1,
          size: clientInfo.size,
        });
      }
    }

    // 2. Asset Index JSON
    let indexFilePath: string | null = null;
    if (details.assetIndex?.url) {
      indexFilePath = path.join(
        gameDir,
        'assets',
        'indexes',
        `${details.assetIndex.id}.json`
      );
      coreTasks.push({
        url: details.assetIndex.url,
        dest: indexFilePath,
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
        coreTasks.push({
          url: lib.downloads.artifact.url,
          dest,
          sha1: lib.downloads.artifact.sha1,
          size: lib.downloads.artifact.size,
        });
      } else if (lib.url) {
        const baseUrl = lib.url.replace(/\/+$/, '');
        coreTasks.push({
          url: `${baseUrl}/${relPath}`,
          dest,
        });
      }

      // Legacy native classifier JARs
      const classifier = getNativeClassifierForLibrary(lib, mojangOS, mojangArch);
      if (classifier && lib.downloads?.classifiers?.[classifier]?.url) {
        const classInfo = lib.downloads.classifiers[classifier];
        const nativeRel =
          classInfo.path ||
          mavenCoordinateToRelativePath(`${lib.name}:${classifier}`);
        const nativeDest = path.join(librariesDir, ...nativeRel.split('/'));
        coreTasks.push({
          url: classInfo.url!,
          dest: nativeDest,
          sha1: classInfo.sha1,
          size: classInfo.size,
        });
      }
    }

    LauncherLogger.shared.log(
      `Verifying ${coreTasks.length} core libraries & client JARs for ${details.id}...`,
      'INFO'
    );

    await this.runConcurrentDownloads(coreTasks, 16, false, onProgress);

    // 4. Parse Asset Index JSON & Download Missing Asset Objects (textures, panorama, sounds, lang)
    if (indexFilePath && fs.existsSync(indexFilePath)) {
      await this.downloadAssetObjectsFromIndex(
        indexFilePath,
        gameDir,
        onProgress
      );
    }

    // 5. Extract native libraries (.dll, .so, .dylib, .jnilib) into versions/<id>/natives
    this.extractNatives(details, gameDir);

    onProgress?.({
      currentItem: 'Done',
      completedItems: 1,
      totalItems: 1,
      bytesDownloaded: 1,
      totalBytes: 1,
      fraction: 1.0,
    });

    LauncherLogger.shared.log(
      `All game libraries, assets, and native binaries verified for ${details.id}.`,
      'INFO'
    );
  }

  public async downloadAssetObjectsFromIndex(
    indexFilePath: string,
    gameDir: string,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<void> {
    let parsed: {
      objects?: Record<string, { hash: string; size: number }>;
      virtual?: boolean;
      map_to_resources?: boolean;
    };
    try {
      parsed = JSON.parse(fs.readFileSync(indexFilePath, 'utf-8'));
    } catch (err: any) {
      LauncherLogger.shared.log(
        `Failed to parse asset index ${path.basename(indexFilePath)}: ${
          err?.message
        }`,
        'WARN'
      );
      return;
    }

    const objects = parsed.objects || {};
    const missingTasks: DownloadTask[] = [];
    const seenHashes = new Set<string>();
    const objectsDir = path.join(gameDir, 'assets', 'objects');

    for (const [, obj] of Object.entries(objects)) {
      if (!obj?.hash || seenHashes.has(obj.hash)) continue;
      seenHashes.add(obj.hash);

      const prefix = obj.hash.slice(0, 2);
      const dest = path.join(objectsDir, prefix, obj.hash);
      if (!this.isFileCached(dest, obj.hash, obj.size, true)) {
        missingTasks.push({
          url: `https://resources.download.minecraft.net/${prefix}/${obj.hash}`,
          dest,
          sha1: obj.hash,
          size: obj.size,
        });
      }
    }

    if (missingTasks.length > 0) {
      const totalMB = (
        missingTasks.reduce((a, b) => a + (b.size || 0), 0) /
        (1024 * 1024)
      ).toFixed(1);
      LauncherLogger.shared.log(
        `Downloading ${missingTasks.length} missing game assets (${totalMB} MB)...`,
        'INFO'
      );
      await this.runConcurrentDownloads(missingTasks, 32, true, onProgress);
    } else {
      LauncherLogger.shared.log(
        `All ${seenHashes.size} asset objects already cached.`,
        'INFO'
      );
    }

    // Populate virtual/legacy assets if required by pre-1.7.3 versions
    if (parsed.virtual || parsed.map_to_resources) {
      const virtualRoot = parsed.map_to_resources
        ? path.join(gameDir, 'resources')
        : path.join(gameDir, 'assets', 'virtual', 'legacy');

      for (const [relKey, obj] of Object.entries(objects)) {
        if (!obj?.hash) continue;
        const prefix = obj.hash.slice(0, 2);
        const src = path.join(objectsDir, prefix, obj.hash);
        const dst = path.join(virtualRoot, ...relKey.split('/'));
        if (fs.existsSync(src) && !fs.existsSync(dst)) {
          try {
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(src, dst);
          } catch {
            // Ignore copy error
          }
        }
      }
    }
  }

  private async runConcurrentDownloads(
    tasks: DownloadTask[],
    concurrency: number,
    fastSizeCheckOnly: boolean,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<void> {
    const totalItems = tasks.length;
    if (totalItems === 0) return;

    const totalBytes = tasks.reduce((acc, t) => acc + (t.size || 50000), 0);
    let completedItems = 0;
    let bytesDownloaded = 0;
    let index = 0;

    const worker = async () => {
      while (index < totalItems) {
        if (this.isCancelled) return;
        const currentIndex = index++;
        const item = tasks[currentIndex];
        const itemName = path.basename(item.dest);

        try {
          await this.downloadFile(
            item.url,
            item.dest,
            item.sha1,
            item.size,
            fastSizeCheckOnly
          );
        } catch (err: any) {
          LauncherLogger.shared.log(
            `Warning downloading ${itemName}: ${err?.message}`,
            'WARN'
          );
        }

        completedItems++;
        bytesDownloaded += item.size || 50000;

        if (
          completedItems === totalItems ||
          completedItems % 10 === 0 ||
          totalItems < 100
        ) {
          onProgress?.({
            currentItem: itemName,
            completedItems,
            totalItems,
            bytesDownloaded,
            totalBytes,
            fraction: completedItems / totalItems,
          });
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(concurrency, totalItems) },
      () => worker()
    );
    await Promise.all(workers);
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
          classInfo.path ||
          mavenCoordinateToRelativePath(`${lib.name}:${classifier}`);
        const jarFile = path.join(librariesDir, ...relPath.split('/'));
        if (fs.existsSync(jarFile)) {
          try {
            extractZipArchive(jarFile, nativesDir, { skipMetaInf: true });
          } catch (err: any) {
            LauncherLogger.shared.log(
              `Failed extracting native JAR ${path.basename(jarFile)}: ${
                err?.message
              }`,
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
              `Failed extracting modern native JAR ${path.basename(jarFile)}: ${
                err?.message
              }`,
              'WARN'
            );
          }
        }
      }
    }
  }
}
