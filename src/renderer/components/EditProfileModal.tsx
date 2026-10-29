import React, { useMemo, useState } from 'react';
import {
  Installation,
  LauncherVisibilityRule,
  ModLoaderType,
  ModLoaderVersionsMap,
  VersionManifest,
} from '../../shared/types';
import { getDirtIconUrl } from '../textures';

interface EditProfileModalProps {
  editingInstallation: Installation | null;
  defaultGameDir: string;
  defaultJavaPath: string;
  manifest: VersionManifest;
  modLoaderVersions: ModLoaderVersionsMap;
  onClose: () => void;
  onSave: (inst: Installation) => void;
  onOpenGameDir: (dir?: string) => void;
  onOpenJavaManager: () => void;
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  editingInstallation,
  defaultGameDir,
  defaultJavaPath,
  manifest,
  modLoaderVersions,
  onClose,
  onSave,
  onOpenGameDir,
  onOpenJavaManager,
}) => {
  const dirtIcon = useMemo(() => getDirtIconUrl(), []);

  const [name, setName] = useState(
    editingInstallation?.name || 'New Profile'
  );
  const [enableCustomGameDir, setEnableCustomGameDir] = useState(
    Boolean(editingInstallation?.gameDirectory)
  );
  const [gameDir, setGameDir] = useState(
    editingInstallation?.gameDirectory || defaultGameDir
  );

  const [enableCustomResolution, setEnableCustomResolution] = useState(
    editingInstallation?.customResolution ||
      (editingInstallation
        ? editingInstallation.resolutionWidth !== 854 ||
          editingInstallation.resolutionHeight !== 480
        : false)
  );
  const [resWidth, setResWidth] = useState(
    String(editingInstallation?.resolutionWidth || 854)
  );
  const [resHeight, setResHeight] = useState(
    String(editingInstallation?.resolutionHeight || 480)
  );

  const [askCrashAssistance, setAskCrashAssistance] = useState(
    editingInstallation?.askCrashAssistance ?? true
  );
  const [enableLauncherVisibility, setEnableLauncherVisibility] = useState(
    editingInstallation?.enableLauncherVisibility ?? false
  );
  const [launcherVisibility, setLauncherVisibility] =
    useState<LauncherVisibilityRule>(
      editingInstallation?.launcherVisibility ||
        'Close launcher when game starts'
    );

  const [modLoader, setModLoader] = useState<ModLoaderType>(
    editingInstallation?.modLoader || 'vanilla'
  );
  const [enableSnapshots, setEnableSnapshots] = useState(
    editingInstallation?.enableSnapshots ?? false
  );
  const [enableBeta, setEnableBeta] = useState(
    editingInstallation?.enableBeta ?? false
  );
  const [enableAlpha, setEnableAlpha] = useState(
    editingInstallation?.enableAlpha ?? false
  );
  const [selectedVersionId, setSelectedVersionId] = useState(
    editingInstallation?.versionId || 'latest-release'
  );

  const [enableCustomJava, setEnableCustomJava] = useState(
    Boolean(editingInstallation?.javaPath)
  );
  const [javaExecutable, setJavaExecutable] = useState(
    editingInstallation?.javaPath || defaultJavaPath
  );
  const [enableJvmArgs, setEnableJvmArgs] = useState(
    editingInstallation ? Boolean(editingInstallation.jvmArguments) : true
  );
  const [jvmArgs, setJvmArgs] = useState(
    editingInstallation?.jvmArguments ||
      '-Xmx2G -XX:+UnlockExperimentalVMOptions -XX:+UseG1GC'
  );

  const availableOptions = useMemo(() => {
    if (modLoader === 'fabric') {
      return modLoaderVersions.fabric.map((v) => ({
        id: `fabric-${v}`,
        title: `Fabric ${v}`,
      }));
    }
    if (modLoader === 'forge') {
      return modLoaderVersions.forge.map((v) => ({
        id: `forge-${v}`,
        title: `Forge ${v}`,
      }));
    }
    if (modLoader === 'neoforge') {
      return modLoaderVersions.neoforge.map((v) => ({
        id: `neoforge-${v}`,
        title: `NeoForge ${v}`,
      }));
    }
    if (modLoader === 'quilt') {
      return modLoaderVersions.quilt.map((v) => ({
        id: `quilt-${v}`,
        title: `Quilt ${v}`,
      }));
    }

    const opts: { id: string; title: string }[] = [
      { id: 'latest-release', title: 'Use Latest Version' },
    ];
    for (const v of manifest.versions || []) {
      if (v.type === 'release') {
        opts.push({ id: v.id, title: `release ${v.id}` });
      } else if (v.type === 'snapshot' && enableSnapshots) {
        opts.push({ id: v.id, title: `snapshot ${v.id}` });
      } else if (v.type === 'old_beta' && enableBeta) {
        opts.push({ id: v.id, title: `old_beta ${v.id}` });
      } else if (v.type === 'old_alpha' && enableAlpha) {
        opts.push({ id: v.id, title: `old_alpha ${v.id}` });
      }
    }
    return opts;
  }, [
    modLoader,
    modLoaderVersions,
    manifest,
    enableSnapshots,
    enableBeta,
    enableAlpha,
  ]);

  const handleLoaderChange = (newLoader: ModLoaderType) => {
    setModLoader(newLoader);
    if (newLoader === 'vanilla') {
      setSelectedVersionId('latest-release');
    } else if (newLoader === 'fabric' && modLoaderVersions.fabric[0]) {
      setSelectedVersionId(`fabric-${modLoaderVersions.fabric[0]}`);
    } else if (newLoader === 'forge' && modLoaderVersions.forge[0]) {
      setSelectedVersionId(`forge-${modLoaderVersions.forge[0]}`);
    } else if (newLoader === 'neoforge' && modLoaderVersions.neoforge[0]) {
      setSelectedVersionId(`neoforge-${modLoaderVersions.neoforge[0]}`);
    } else if (newLoader === 'quilt' && modLoaderVersions.quilt[0]) {
      setSelectedVersionId(`quilt-${modLoaderVersions.quilt[0]}`);
    }
  };

  const handleSave = () => {
    const width = parseInt(resWidth, 10) || 854;
    const height = parseInt(resHeight, 10) || 480;
    const finalArgs = enableJvmArgs && jvmArgs.trim() ? jvmArgs.trim() : undefined;

    let maxMemoryMB = 2048;
    if (finalArgs) {
      const gMatch = finalArgs.match(/-Xmx(\d+)[gG]/);
      const mMatch = finalArgs.match(/-Xmx(\d+)[mM]/);
      if (gMatch) maxMemoryMB = parseInt(gMatch[1], 10) * 1024;
      else if (mMatch) maxMemoryMB = parseInt(mMatch[1], 10);
    }

    const now = new Date().toISOString();
    const saved: Installation = {
      id: editingInstallation?.id || `profile-${Date.now()}`,
      name: name.trim() || 'Unnamed Profile',
      versionId: selectedVersionId,
      gameDirectory:
        enableCustomGameDir && gameDir.trim() ? gameDir.trim() : undefined,
      javaPath:
        enableCustomJava && javaExecutable.trim()
          ? javaExecutable.trim()
          : undefined,
      jvmArguments: finalArgs,
      minMemoryMB: 1024,
      maxMemoryMB,
      resolutionWidth: width,
      resolutionHeight: height,
      customResolution: enableCustomResolution,
      fullScreen: false,
      modLoader,
      enableSnapshots,
      enableBeta,
      enableAlpha,
      askCrashAssistance,
      enableLauncherVisibility,
      launcherVisibility,
      createdDate: editingInstallation?.createdDate || now,
      lastUsedDate: now,
    };

    onSave(saved);
  };

  return (
    <div className="mc-modal-backdrop">
      <div className="mc-dialog">
        {/* Title Bar */}
        <div className="mc-dialog-titlebar">
          <div className="mc-dialog-title-left">
            {dirtIcon && (
              <img src={dirtIcon} alt="" className="mc-dirt-icon" />
            )}
            <span>Profile Editor</span>
          </div>
          <button className="mc-dialog-close" onClick={onClose}>
            ✕
          </button>
        </div>

        {/* Scrollable Middle Form */}
        <div className="mc-dialog-body">
          {/* Group 1: Profile Info */}
          <fieldset className="mc-groupbox">
            <legend>Profile Info</legend>

            <div className="mc-form-row">
              <span style={{ width: 115, flexShrink: 0 }}>Profile Name:</span>
              <input
                className="mc-input"
                style={{ flex: 1 }}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="mc-form-row">
              <label
                className="mc-checkbox-label"
                style={{ width: 115, flexShrink: 0 }}
                onClick={() => setEnableCustomGameDir((v) => !v)}
              >
                <span className="mc-checkbox-box">
                  {enableCustomGameDir ? '✓' : ''}
                </span>
                <span>Game Directory:</span>
              </label>
              <input
                className="mc-input"
                style={{ flex: 1 }}
                disabled={!enableCustomGameDir}
                value={gameDir}
                onChange={(e) => setGameDir(e.target.value)}
              />
            </div>

            <div className="mc-form-row">
              <label
                className="mc-checkbox-label"
                style={{ width: 115, flexShrink: 0 }}
                onClick={() => setEnableCustomResolution((v) => !v)}
              >
                <span className="mc-checkbox-box">
                  {enableCustomResolution ? '✓' : ''}
                </span>
                <span>Resolution:</span>
              </label>
              <input
                className="mc-input"
                style={{ width: 65 }}
                disabled={!enableCustomResolution}
                value={resWidth}
                onChange={(e) => setResWidth(e.target.value)}
              />
              <span>x</span>
              <input
                className="mc-input"
                style={{ width: 65 }}
                disabled={!enableCustomResolution}
                value={resHeight}
                onChange={(e) => setResHeight(e.target.value)}
              />
            </div>

            <div className="mc-form-row">
              <label
                className="mc-checkbox-label"
                onClick={() => setAskCrashAssistance((v) => !v)}
              >
                <span className="mc-checkbox-box">
                  {askCrashAssistance ? '✓' : ''}
                </span>
                <span>
                  Automatically ask Mojang for assistance with fixing crashes
                </span>
              </label>
            </div>

            <div className="mc-form-row">
              <label
                className="mc-checkbox-label"
                style={{ width: 115, flexShrink: 0 }}
                onClick={() => setEnableLauncherVisibility((v) => !v)}
              >
                <span className="mc-checkbox-box">
                  {enableLauncherVisibility ? '✓' : ''}
                </span>
                <span>Launcher Visibility:</span>
              </label>
              <div
                className={`mc-select-wrapper ${
                  !enableLauncherVisibility ? 'disabled' : ''
                }`}
                style={{ flex: 1, height: 21 }}
              >
                <select
                  className="mc-select"
                  disabled={!enableLauncherVisibility}
                  value={launcherVisibility}
                  onChange={(e) =>
                    setLauncherVisibility(
                      e.target.value as LauncherVisibilityRule
                    )
                  }
                >
                  <option value="Close launcher when game starts">
                    Close launcher when game starts
                  </option>
                  <option value="Keep the launcher open">
                    Keep the launcher open
                  </option>
                  <option value="Hide launcher and re-open when game closes">
                    Hide launcher and re-open when game closes
                  </option>
                </select>
                <div className="mc-select-arrow">▼</div>
              </div>
            </div>
          </fieldset>

          {/* Group 2: Version Selection */}
          <fieldset className="mc-groupbox">
            <legend>Version Selection</legend>

            <div className="mc-form-row">
              <span style={{ width: 80, flexShrink: 0 }}>Mod Loader:</span>
              <div
                className="mc-select-wrapper"
                style={{ flex: 1, height: 21 }}
              >
                <select
                  className="mc-select"
                  value={modLoader}
                  onChange={(e) =>
                    handleLoaderChange(e.target.value as ModLoaderType)
                  }
                >
                  <option value="vanilla">Vanilla (Official)</option>
                  <option value="fabric">Fabric</option>
                  <option value="forge">Forge</option>
                  <option value="neoforge">NeoForge</option>
                  <option value="quilt">Quilt</option>
                </select>
                <div className="mc-select-arrow">▼</div>
              </div>
            </div>

            {modLoader === 'vanilla' && (
              <>
                <div className="mc-form-row">
                  <label
                    className="mc-checkbox-label"
                    onClick={() => setEnableSnapshots((v) => !v)}
                  >
                    <span className="mc-checkbox-box">
                      {enableSnapshots ? '✓' : ''}
                    </span>
                    <span>
                      Enable experimental development versions (&quot;snapshots&quot;)
                    </span>
                  </label>
                </div>

                <div className="mc-form-row">
                  <label
                    className="mc-checkbox-label"
                    onClick={() => setEnableBeta((v) => !v)}
                  >
                    <span className="mc-checkbox-box">
                      {enableBeta ? '✓' : ''}
                    </span>
                    <span>
                      Allow use of old &quot;Beta&quot; minecraft versions (From
                      2010-2011)
                    </span>
                  </label>
                </div>

                <div className="mc-form-row">
                  <label
                    className="mc-checkbox-label"
                    onClick={() => setEnableAlpha((v) => !v)}
                  >
                    <span className="mc-checkbox-box">
                      {enableAlpha ? '✓' : ''}
                    </span>
                    <span>
                      Allow use of old &quot;Alpha&quot; minecraft versions (From
                      2010)
                    </span>
                  </label>
                </div>
              </>
            )}

            <div className="mc-form-row">
              <span style={{ width: 80, flexShrink: 0 }}>Use version:</span>
              <div
                className="mc-select-wrapper"
                style={{ flex: 1, height: 21 }}
              >
                <select
                  className="mc-select"
                  value={selectedVersionId}
                  onChange={(e) => setSelectedVersionId(e.target.value)}
                >
                  {availableOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.title}
                    </option>
                  ))}
                </select>
                <div className="mc-select-arrow">▼</div>
              </div>
            </div>
          </fieldset>

          {/* Group 3: Java Settings (Advanced) */}
          <fieldset className="mc-groupbox">
            <legend>Java Settings (Advanced)</legend>

            <div className="mc-form-row">
              <label
                className="mc-checkbox-label"
                style={{ width: 115, flexShrink: 0 }}
                onClick={() => setEnableCustomJava((v) => !v)}
              >
                <span className="mc-checkbox-box">
                  {enableCustomJava ? '✓' : ''}
                </span>
                <span>Executable:</span>
              </label>
              <input
                className="mc-input"
                style={{ flex: 1 }}
                disabled={!enableCustomJava}
                value={javaExecutable}
                onChange={(e) => setJavaExecutable(e.target.value)}
              />
              <button
                className="mc-btn"
                style={{ height: 21, padding: '0 6px' }}
                onClick={onOpenJavaManager}
                title="Manage Isolated Java 8, 17 & 21 Runtimes"
              >
                Java Manager
              </button>
            </div>

            <div className="mc-form-row">
              <label
                className="mc-checkbox-label"
                style={{ width: 115, flexShrink: 0 }}
                onClick={() => setEnableJvmArgs((v) => !v)}
              >
                <span className="mc-checkbox-box">
                  {enableJvmArgs ? '✓' : ''}
                </span>
                <span>JVM Arguments:</span>
              </label>
              <input
                className="mc-input"
                style={{ flex: 1 }}
                disabled={!enableJvmArgs}
                value={jvmArgs}
                onChange={(e) => setJvmArgs(e.target.value)}
              />
            </div>
          </fieldset>
        </div>

        {/* Pinned Bottom Action Bar */}
        <div className="mc-dialog-footer">
          <button
            className="mc-btn"
            style={{ width: 75, height: 23 }}
            onClick={onClose}
          >
            Cancel
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="mc-btn"
              style={{ width: 110, height: 23 }}
              onClick={() =>
                onOpenGameDir(enableCustomGameDir ? gameDir : defaultGameDir)
              }
            >
              Open Game Dir
            </button>
            <button
              className="mc-btn"
              style={{ width: 95, height: 23 }}
              onClick={handleSave}
            >
              Save Profile
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
