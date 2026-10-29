import React from 'react';
import {
  AuthAccount,
  DownloadProgress,
  Installation,
  LaunchState,
} from '../../shared/types';

interface PlayControlsProps {
  installations: Installation[];
  selectedInstallation: Installation;
  activeAccount: AuthAccount;
  launchState: LaunchState;
  downloadProgress: DownloadProgress | null;
  onSelectInstallation: (id: string) => void;
  onNewProfile: () => void;
  onEditProfile: (inst: Installation) => void;
  onPlay: () => void;
  onKillGame: () => void;
  onSwitchUser: () => void;
}

export const PlayControls: React.FC<PlayControlsProps> = ({
  installations,
  selectedInstallation,
  activeAccount,
  launchState,
  downloadProgress,
  onSelectInstallation,
  onNewProfile,
  onEditProfile,
  onPlay,
  onKillGame,
  onSwitchUser,
}) => {
  const isRunning = launchState.status === 'running';
  const isLaunching =
    launchState.status === 'resolvingMetadata' ||
    launchState.status === 'checkingJava' ||
    launchState.status === 'downloading' ||
    launchState.status === 'launching';

  const versionDisplay =
    selectedInstallation.versionId === 'latest-release'
      ? 'latest-release'
      : selectedInstallation.versionId;

  return (
    <div className="mc-bottom-wrapper">
      {downloadProgress && (
        <div className="mc-progress-strip">
          <div className="mc-progress-track">
            <div
              className="mc-progress-fill"
              style={{
                width: `${Math.round(downloadProgress.fraction * 100)}%`,
              }}
            />
            <div className="mc-progress-label">
              Downloading {downloadProgress.currentItem} (
              {downloadProgress.completedItems}/{downloadProgress.totalItems})
            </div>
          </div>
        </div>
      )}

      <div className="mc-bottom-divider" />

      <div className="mc-bottom-bar">
        {/* LEFT COLUMN: Exact 190px width matching row 1 and row 2 */}
        <div className="mc-bottom-left">
          <div className="mc-profile-row-top">
            <span className="mc-profile-label">Profile:</span>
            <div
              className="mc-select-wrapper"
              style={{ width: 144, height: 22 }}
            >
              <select
                className="mc-select"
                value={selectedInstallation.id}
                onChange={(e) => onSelectInstallation(e.target.value)}
              >
                {installations.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                  </option>
                ))}
              </select>
              <div className="mc-select-arrow">▼</div>
            </div>
          </div>

          <div className="mc-profile-row-bottom">
            <button
              className="mc-btn"
              style={{ width: 93, height: 23 }}
              onClick={onNewProfile}
            >
              New Profile
            </button>
            <button
              className="mc-btn"
              style={{ width: 93, height: 23 }}
              onClick={() => onEditProfile(selectedInstallation)}
            >
              Edit Profile
            </button>
          </div>
        </div>

        {/* CENTER: Classic Play Button */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isRunning ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 'bold', fontSize: 11 }}>RUNNING</div>
                <div style={{ fontSize: 10, color: '#666666' }}>
                  PID: {launchState.pid}
                </div>
              </div>
              <button
                className="mc-btn"
                style={{ width: 90, height: 32 }}
                onClick={onKillGame}
              >
                Kill Game
              </button>
            </div>
          ) : isLaunching ? (
            <div style={{ textAlign: 'center', width: 220 }}>
              <div style={{ fontWeight: 'bold', fontSize: 12 }}>
                Launching...
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: '#4d4d4d',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {launchState.message}
              </div>
            </div>
          ) : (
            <button className="mc-btn mc-play-btn" onClick={onPlay}>
              Play
            </button>
          )}
        </div>

        {/* RIGHT COLUMN: Welcome & Switch User */}
        <div className="mc-bottom-right">
          <div className="mc-welcome-line">
            Welcome, <strong>{activeAccount.username}</strong>
          </div>
          <div className="mc-ready-line">
            {launchState.status === 'error'
              ? `Error: ${launchState.message}`
              : `Ready to update & play Minecraft ${versionDisplay}`}
          </div>
          <button
            className="mc-btn"
            style={{ width: 88, height: 23, marginTop: 1 }}
            onClick={onSwitchUser}
          >
            Switch User
          </button>
        </div>
      </div>
    </div>
  );
};
