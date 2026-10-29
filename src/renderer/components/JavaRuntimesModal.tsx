import React, { useMemo, useState } from 'react';
import { JavaRuntimeInfo } from '../../shared/types';
import { getDirtIconUrl } from '../textures';

interface JavaRuntimesModalProps {
  managedRuntimes: Record<number, string>;
  systemRuntimes: JavaRuntimeInfo[];
  onInstallRuntime: (major: number) => Promise<void>;
  onDeleteRuntime: (major: number) => Promise<void>;
  onClose: () => void;
}

const MANAGED_VERSIONS = [
  {
    major: 8,
    label: 'Java 8 (OpenJDK 8 LTS)',
    desc: 'Required for classic Minecraft 1.0 – 1.16.5 & Legacy Forge',
  },
  {
    major: 17,
    label: 'Java 17 (OpenJDK 17 LTS)',
    desc: 'Required for Minecraft 1.17 – 1.20.4',
  },
  {
    major: 21,
    label: 'Java 21 (OpenJDK 21 LTS)',
    desc: 'Required for Minecraft 1.20.5+ and 1.21+',
  },
];

export const JavaRuntimesModal: React.FC<JavaRuntimesModalProps> = ({
  managedRuntimes,
  systemRuntimes,
  onInstallRuntime,
  onDeleteRuntime,
  onClose,
}) => {
  const dirtIcon = useMemo(() => getDirtIconUrl(), []);
  const [busyMajor, setBusyMajor] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleInstall = async (major: number) => {
    setErrorMsg(null);
    setBusyMajor(major);
    try {
      await onInstallRuntime(major);
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to install Java ${major}`);
    } finally {
      setBusyMajor(null);
    }
  };

  const handleDelete = async (major: number) => {
    setErrorMsg(null);
    setBusyMajor(major);
    try {
      await onDeleteRuntime(major);
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to remove Java ${major}`);
    } finally {
      setBusyMajor(null);
    }
  };

  return (
    <div className="mc-modal-backdrop" style={{ zIndex: 120 }}>
      <div className="mc-dialog" style={{ width: 520, height: 420 }}>
        <div className="mc-dialog-titlebar">
          <div className="mc-dialog-title-left">
            {dirtIcon && <img src={dirtIcon} alt="" className="mc-dirt-icon" />}
            <span>Java Runtime Manager (Isolated OpenJDK)</span>
          </div>
          <button className="mc-dialog-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="mc-dialog-body">
          <fieldset className="mc-groupbox">
            <legend>Managed Launcher Java Runtimes (Eclipse Adoptium)</legend>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {MANAGED_VERSIONS.map((item) => {
                const installedPath = managedRuntimes[item.major];
                const isBusy = busyMajor === item.major;
                return (
                  <div
                    key={item.major}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '4px 6px',
                      background: '#ffffff',
                      border: '1px solid #b3b3b3',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1, paddingRight: 8 }}>
                      <div style={{ fontWeight: 'bold' }}>
                        {item.label}{' '}
                        <span
                          style={{
                            color: installedPath ? '#1a801a' : '#777777',
                            fontWeight: 'normal',
                          }}
                        >
                          {installedPath ? '[Installed]' : '[Not Installed]'}
                        </span>
                      </div>
                      <div style={{ color: '#555555', fontSize: 10 }}>
                        {installedPath || item.desc}
                      </div>
                    </div>

                    {installedPath ? (
                      <button
                        className="mc-btn"
                        style={{ width: 85, height: 22 }}
                        disabled={busyMajor !== null}
                        onClick={() => handleDelete(item.major)}
                      >
                        {isBusy ? 'Removing...' : 'Remove'}
                      </button>
                    ) : (
                      <button
                        className="mc-btn"
                        style={{ width: 95, height: 22 }}
                        disabled={busyMajor !== null}
                        onClick={() => handleInstall(item.major)}
                      >
                        {isBusy ? 'Downloading...' : `Download JRE ${item.major}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {errorMsg && (
              <div style={{ color: '#c92a2a', marginTop: 6 }}>{errorMsg}</div>
            )}
          </fieldset>

          <fieldset
            className="mc-groupbox"
            style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
          >
            <legend>Discovered Java Runtimes ({systemRuntimes.length})</legend>
            <div className="mc-table-box" style={{ flex: 1 }}>
              <div className="mc-table-header">
                <div className="mc-table-header-cell" style={{ width: 65 }}>
                  Java
                </div>
                <div className="mc-table-header-cell" style={{ width: 120 }}>
                  Vendor
                </div>
                <div className="mc-table-header-cell">Executable Path</div>
              </div>
              <div className="mc-table-body">
                {systemRuntimes.map((rt) => (
                  <div key={rt.path} className="mc-table-row">
                    <div className="mc-table-cell" style={{ width: 65 }}>
                      Java {rt.majorVersion}
                    </div>
                    <div className="mc-table-cell" style={{ width: 120 }}>
                      {rt.vendor}
                    </div>
                    <div className="mc-table-cell" style={{ flex: 1 }}>
                      {rt.path}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </fieldset>
        </div>

        <div className="mc-dialog-footer">
          <span style={{ color: '#555555' }}>
            MCLegacy automatically downloads the required Java runtime before launch.
          </span>
          <button
            className="mc-btn"
            style={{ width: 80, height: 23 }}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
