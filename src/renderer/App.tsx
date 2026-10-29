import React, { useEffect, useState } from 'react';
import {
  AuthAccount,
  DownloadProgress,
  InitialLauncherData,
  Installation,
  JavaRuntimeInfo,
  LaunchState,
  LogMessage,
  ModLoaderVersionsMap,
  SavedLocalSkin,
  VersionManifest,
} from '../shared/types';
import { NewsPanel } from './components/NewsPanel';
import { LogsView } from './components/LogsView';
import { ProfileEditorView } from './components/ProfileEditorView';
import { SkinEditorView } from './components/SkinEditorView';
import { PlayControls } from './components/PlayControls';
import { EditProfileModal } from './components/EditProfileModal';
import { AccountModal } from './components/AccountModal';
import { JavaRuntimesModal } from './components/JavaRuntimesModal';

declare global {
  interface Window {
    mclegacy: typeof import('../preload/index').mclegacyAPI;
  }
}

type LauncherTab =
  | 'updateNotes'
  | 'launcherLog'
  | 'profileEditor'
  | 'skinEditor';

export const App: React.FC = () => {
  const [selectedTab, setSelectedTab] = useState<LauncherTab>('updateNotes');
  const [defaultGameDir, setDefaultGameDir] = useState('~/.minecraft');
  const [defaultJavaPath, setDefaultJavaPath] = useState('/usr/bin/java');
  const [installations, setInstallations] = useState<Installation[]>([]);
  const [selectedInstallationId, setSelectedInstallationId] = useState('');
  const [accounts, setAccounts] = useState<AuthAccount[]>([]);
  const [activeAccountId, setActiveAccountId] = useState('');
  const [manifest, setManifest] = useState<VersionManifest>({
    latest: { release: '1.20.4', snapshot: '24w14a' },
    versions: [],
  });
  const [modLoaderVersions, setModLoaderVersions] =
    useState<ModLoaderVersionsMap>({
      fabric: [],
      forge: [],
      neoforge: [],
      quilt: [],
    });
  const [logs, setLogs] = useState<LogMessage[]>([]);
  const [launchState, setLaunchState] = useState<LaunchState>({
    status: 'idle',
  });
  const [downloadProgress, setDownloadProgress] =
    useState<DownloadProgress | null>(null);
  const [managedRuntimes, setManagedRuntimes] = useState<
    Record<number, string>
  >({});
  const [systemRuntimes, setSystemRuntimes] = useState<JavaRuntimeInfo[]>([]);
  const [savedSkins, setSavedSkins] = useState<SavedLocalSkin[]>([]);

  // Modals
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Installation | null>(
    null
  );
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showJavaModal, setShowJavaModal] = useState(false);

  useEffect(() => {
    if (!window.mclegacy) return;

    window.mclegacy.getInitialData().then((data: InitialLauncherData) => {
      setDefaultGameDir(data.defaultGameDir);
      setDefaultJavaPath(data.defaultJavaPath);
      setInstallations(data.installations);
      setSelectedInstallationId(data.selectedInstallationId);
      setAccounts(data.accounts);
      setActiveAccountId(data.activeAccountId);
      setManifest(data.manifest);
      setModLoaderVersions(data.modLoaderVersions);
      setLogs(data.logs);
      setLaunchState(data.launchState);
      setManagedRuntimes(data.managedRuntimes);
      setSystemRuntimes(data.systemRuntimes);
      setSavedSkins(data.savedSkins || []);
    });

    window.mclegacy.refreshManifests().then((res) => {
      if (res?.manifest) setManifest(res.manifest);
      if (res?.modLoaders) setModLoaderVersions(res.modLoaders);
    });

    const unsubLog = window.mclegacy.onLog((log) => {
      setLogs((prev) => [...prev.slice(-1999), log]);
    });
    const unsubState = window.mclegacy.onLaunchState((st) => {
      setLaunchState(st);
    });
    const unsubProg = window.mclegacy.onDownloadProgress((prog) => {
      setDownloadProgress(prog);
    });

    return () => {
      unsubLog();
      unsubState();
      unsubProg();
    };
  }, []);

  const selectedInstallation =
    installations.find((i) => i.id === selectedInstallationId) ||
    installations[0] || {
      id: 'default',
      name: 'Latest Release',
      versionId: 'latest-release',
      minMemoryMB: 1024,
      maxMemoryMB: 4096,
      resolutionWidth: 854,
      resolutionHeight: 480,
      customResolution: false,
      fullScreen: false,
      modLoader: 'vanilla',
      enableSnapshots: false,
      enableBeta: false,
      enableAlpha: false,
      askCrashAssistance: true,
      enableLauncherVisibility: false,
      launcherVisibility: 'Close launcher when game starts',
      createdDate: '',
      lastUsedDate: '',
    };

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ||
    accounts[0] || {
      id: 'offline-steve',
      username: 'Steve',
      uuid: '00000000-0000-0000-0000-000000000000',
      type: 'offline',
    };

  return (
    <div className="mc-launcher-root">
      {/* Header & Classic Tab Bar */}
      <div className="mc-header-bar">
        <div className="mc-tab-strip">
          <button
            className={`mc-tab-btn ${
              selectedTab === 'updateNotes' ? 'active' : ''
            }`}
            onClick={() => setSelectedTab('updateNotes')}
          >
            Update Notes
          </button>
          <button
            className={`mc-tab-btn ${
              selectedTab === 'launcherLog' ? 'active' : ''
            }`}
            onClick={() => setSelectedTab('launcherLog')}
          >
            Launcher Log
          </button>
          <button
            className={`mc-tab-btn ${
              selectedTab === 'profileEditor' ? 'active' : ''
            }`}
            onClick={() => setSelectedTab('profileEditor')}
          >
            Profile Editor
          </button>
          <button
            className={`mc-tab-btn ${
              selectedTab === 'skinEditor' ? 'active' : ''
            }`}
            onClick={() => setSelectedTab('skinEditor')}
          >
            Skin Editor
          </button>
        </div>
        <div className="mc-header-divider" />
      </div>

      {/* Central Tab Content */}
      <div className="mc-center-panel">
        {selectedTab === 'updateNotes' && (
          <NewsPanel
            onOpenExternal={(url) => window.mclegacy?.openExternal(url)}
          />
        )}

        {selectedTab === 'launcherLog' && (
          <LogsView
            logs={logs}
            onCopyLogs={(text) => window.mclegacy?.copyToClipboard(text)}
            onClearLogs={() => {
              window.mclegacy?.clearLogs();
              setLogs([]);
            }}
          />
        )}

        {selectedTab === 'profileEditor' && (
          <ProfileEditorView
            installations={installations}
            selectedId={selectedInstallation.id}
            onSelect={async (id) => {
              const sel = await window.mclegacy?.selectInstallation(id);
              if (sel) setSelectedInstallationId(sel);
            }}
            onAddProfile={() => {
              setEditingProfile(null);
              setShowEditModal(true);
            }}
            onEditProfile={(inst) => {
              setEditingProfile(inst);
              setShowEditModal(true);
            }}
            onDeleteProfile={async (id) => {
              const res = await window.mclegacy?.deleteInstallation(id);
              if (res) {
                setInstallations(res.installations);
                setSelectedInstallationId(res.selectedInstallationId);
              }
            }}
            onOpenJavaManager={() => setShowJavaModal(true)}
          />
        )}

        {selectedTab === 'skinEditor' && (
          <SkinEditorView
            activeAccount={activeAccount}
            savedSkins={savedSkins}
            onUpdateSavedSkins={(skins) => setSavedSkins(skins)}
            onOpenAccountModal={() => setShowAccountModal(true)}
          />
        )}
      </div>

      {/* Bottom Controls Bar */}
      <PlayControls
        installations={installations}
        selectedInstallation={selectedInstallation}
        activeAccount={activeAccount}
        launchState={launchState}
        downloadProgress={downloadProgress}
        onSelectInstallation={async (id) => {
          const sel = await window.mclegacy?.selectInstallation(id);
          if (sel) setSelectedInstallationId(sel);
        }}
        onNewProfile={() => {
          setEditingProfile(null);
          setShowEditModal(true);
        }}
        onEditProfile={(inst) => {
          setEditingProfile(inst);
          setShowEditModal(true);
        }}
        onPlay={() => {
          window.mclegacy?.launchGame(selectedInstallation);
        }}
        onKillGame={() => {
          window.mclegacy?.killGame();
        }}
        onSwitchUser={() => setShowAccountModal(true)}
      />

      {/* Profile Editor Popup Modal (560x460) */}
      {showEditModal && (
        <EditProfileModal
          editingInstallation={editingProfile}
          defaultGameDir={defaultGameDir}
          defaultJavaPath={defaultJavaPath}
          manifest={manifest}
          modLoaderVersions={modLoaderVersions}
          onClose={() => setShowEditModal(false)}
          onSave={async (saved) => {
            const res = await window.mclegacy?.saveInstallation(saved);
            if (res) {
              setInstallations(res.installations);
              setSelectedInstallationId(res.selectedInstallationId);
            }
            setShowEditModal(false);
          }}
          onOpenGameDir={(dir) => window.mclegacy?.openFolder(dir)}
          onOpenJavaManager={() => setShowJavaModal(true)}
        />
      )}

      {/* Account Manager Popup Modal */}
      {showAccountModal && (
        <AccountModal
          accounts={accounts}
          activeAccountId={activeAccount.id}
          onClose={() => setShowAccountModal(false)}
          onSelectAccount={async (id) => {
            const active = await window.mclegacy?.selectAccount(id);
            if (active) setActiveAccountId(active);
          }}
          onRemoveAccount={async (id) => {
            const res = await window.mclegacy?.removeAccount(id);
            if (res) {
              setAccounts(res.accounts);
              setActiveAccountId(res.activeAccountId);
            }
          }}
          onAddOfflineAccount={async (username) => {
            const res = await window.mclegacy?.addOfflineAccount(username);
            if (res) {
              setAccounts(res.accounts);
              setActiveAccountId(res.activeAccountId);
            }
          }}
          onStartMicrosoftLogin={() =>
            window.mclegacy.requestMicrosoftDeviceCode()
          }
          onPollMicrosoftLogin={async (code) => {
            const res = await window.mclegacy.pollMicrosoftLogin(code);
            if (res) {
              setAccounts(res.accounts);
              setActiveAccountId(res.activeAccountId);
            }
          }}
          onCancelMicrosoftLogin={() => {
            window.mclegacy?.cancelMicrosoftLogin();
          }}
          onOpenExternal={(url) => window.mclegacy?.openExternal(url)}
          onCopyText={(text) => window.mclegacy?.copyToClipboard(text)}
        />
      )}

      {/* Managed Java Runtimes Popup Modal */}
      {showJavaModal && (
        <JavaRuntimesModal
          managedRuntimes={managedRuntimes}
          systemRuntimes={systemRuntimes}
          onInstallRuntime={async (major) => {
            const res = await window.mclegacy?.installJavaRuntime(major);
            if (res) {
              setManagedRuntimes(res.managedRuntimes);
              setSystemRuntimes(res.systemRuntimes);
            }
          }}
          onDeleteRuntime={async (major) => {
            const res = await window.mclegacy?.deleteJavaRuntime(major);
            if (res) {
              setManagedRuntimes(res.managedRuntimes);
              setSystemRuntimes(res.systemRuntimes);
            }
          }}
          onClose={() => setShowJavaModal(false)}
        />
      )}
    </div>
  );
};
