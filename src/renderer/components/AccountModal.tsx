import React, { useMemo, useState } from 'react';
import { AuthAccount, DeviceCodeResponse } from '../../shared/types';
import { getDirtIconUrl } from '../textures';

interface AccountModalProps {
  accounts: AuthAccount[];
  activeAccountId: string;
  onClose: () => void;
  onSelectAccount: (id: string) => void;
  onRemoveAccount: (id: string) => void;
  onAddOfflineAccount: (username: string) => void;
  onStartMicrosoftLogin: () => Promise<DeviceCodeResponse>;
  onPollMicrosoftLogin: (code: DeviceCodeResponse) => Promise<void>;
  onCancelMicrosoftLogin: () => void;
  onOpenExternal: (url: string) => void;
  onCopyText: (text: string) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  accounts,
  activeAccountId,
  onClose,
  onSelectAccount,
  onRemoveAccount,
  onAddOfflineAccount,
  onStartMicrosoftLogin,
  onPollMicrosoftLogin,
  onCancelMicrosoftLogin,
  onOpenExternal,
  onCopyText,
}) => {
  const dirtIcon = useMemo(() => getDirtIconUrl(), []);
  const [offlineName, setOfflineName] = useState('');
  const [deviceCode, setDeviceCode] = useState<DeviceCodeResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleStartMsa = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const code = await onStartMicrosoftLogin();
      setDeviceCode(code);
      onOpenExternal(code.verification_uri);
      await onPollMicrosoftLogin(code);
      setDeviceCode(null);
      setAuthLoading(false);
    } catch (err: any) {
      const raw = String(err?.message || 'Authentication failed');
      const cleaned = raw.replace(/^Error invoking remote method '[^']+': Error:\s*/i, '');
      setAuthError(cleaned);
      setAuthLoading(false);
      setDeviceCode(null);
    }
  };

  const handleCancel = () => {
    onCancelMicrosoftLogin();
    setDeviceCode(null);
    setAuthLoading(false);
  };

  return (
    <div className="mc-modal-backdrop">
      <div className="mc-dialog" style={{ width: 480, height: 420 }}>
        <div className="mc-dialog-titlebar">
          <div className="mc-dialog-title-left">
            {dirtIcon && <img src={dirtIcon} alt="" className="mc-dirt-icon" />}
            <span>Switch User / Account Manager</span>
          </div>
          <button
            className="mc-dialog-close"
            onClick={() => {
              handleCancel();
              onClose();
            }}
          >
            ✕
          </button>
        </div>

        <div className="mc-dialog-body">
          {/* Microsoft Account Section */}
          <fieldset className="mc-groupbox">
            <legend>Microsoft Account (Official Java Edition)</legend>
            {deviceCode ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div>
                  1. Open activation link:{' '}
                  <span
                    className="mc-link"
                    onClick={() => onOpenExternal(deviceCode.verification_uri)}
                  >
                    {deviceCode.verification_uri}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>2. Enter code:</span>
                  <strong
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 15,
                      background: '#ffffff',
                      border: '1px solid #808080',
                      padding: '2px 8px',
                    }}
                  >
                    {deviceCode.user_code}
                  </strong>
                  <button
                    className="mc-btn"
                    style={{ height: 22 }}
                    onClick={() => {
                      onCopyText(deviceCode.user_code);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                  >
                    {copied ? 'Copied!' : 'Copy Code'}
                  </button>
                  <button
                    className="mc-btn"
                    style={{ height: 22 }}
                    onClick={handleCancel}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>Sign in with Xbox Live / Microsoft Account:</span>
                <button
                  className="mc-btn"
                  style={{ width: 145, height: 23 }}
                  disabled={authLoading}
                  onClick={handleStartMsa}
                >
                  {authLoading ? 'Connecting...' : 'Sign in with Microsoft'}
                </button>
              </div>
            )}
            {authError && (
              <div style={{ color: '#c92a2a', marginTop: 4 }}>{authError}</div>
            )}
          </fieldset>

          {/* Offline Profile Section */}
          <fieldset className="mc-groupbox">
            <legend>Offline / Local Profile</legend>
            <div className="mc-form-row">
              <span style={{ width: 70 }}>Username:</span>
              <input
                className="mc-input"
                style={{ flex: 1 }}
                placeholder="Enter player name..."
                value={offlineName}
                onChange={(e) => setOfflineName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && offlineName.trim()) {
                    onAddOfflineAccount(offlineName.trim());
                    setOfflineName('');
                  }
                }}
              />
              <button
                className="mc-btn"
                style={{ width: 95, height: 21 }}
                disabled={!offlineName.trim()}
                onClick={() => {
                  onAddOfflineAccount(offlineName.trim());
                  setOfflineName('');
                }}
              >
                Add Player
              </button>
            </div>
          </fieldset>

          {/* Saved Accounts Table */}
          <fieldset
            className="mc-groupbox"
            style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
          >
            <legend>Saved Accounts ({accounts.length})</legend>
            <div className="mc-table-box" style={{ flex: 1 }}>
              <div className="mc-table-header">
                <div className="mc-table-header-cell" style={{ width: 150 }}>
                  Username
                </div>
                <div className="mc-table-header-cell" style={{ width: 90 }}>
                  Type
                </div>
                <div className="mc-table-header-cell">UUID</div>
              </div>
              <div className="mc-table-body">
                {accounts.map((acc) => {
                  const isSelected = acc.id === activeAccountId;
                  return (
                    <div
                      key={acc.id}
                      className={`mc-table-row ${isSelected ? 'selected' : ''}`}
                      onClick={() => onSelectAccount(acc.id)}
                    >
                      <div className="mc-table-cell" style={{ width: 150 }}>
                        {acc.username} {isSelected ? '(Active)' : ''}
                      </div>
                      <div className="mc-table-cell" style={{ width: 90 }}>
                        {acc.type === 'microsoft' ? 'Microsoft' : 'Offline'}
                      </div>
                      <div className="mc-table-cell" style={{ flex: 1 }}>
                        {acc.uuid}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </fieldset>
        </div>

        <div className="mc-dialog-footer">
          <button
            className="mc-btn"
            style={{ width: 110, height: 23 }}
            disabled={accounts.length <= 1}
            onClick={() => onRemoveAccount(activeAccountId)}
          >
            Remove Selected
          </button>

          <button
            className="mc-btn"
            style={{ width: 85, height: 23 }}
            onClick={() => {
              handleCancel();
              onClose();
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
