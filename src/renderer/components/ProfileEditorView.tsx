import React from 'react';
import { Installation } from '../../shared/types';

interface ProfileEditorViewProps {
  installations: Installation[];
  selectedId: string;
  onSelect: (id: string) => void;
  onAddProfile: () => void;
  onEditProfile: (inst: Installation) => void;
  onDeleteProfile: (id: string) => void;
  onOpenJavaManager: () => void;
}

export const ProfileEditorView: React.FC<ProfileEditorViewProps> = ({
  installations,
  selectedId,
  onSelect,
  onAddProfile,
  onEditProfile,
  onDeleteProfile,
  onOpenJavaManager,
}) => {
  const activeProfile =
    installations.find((i) => i.id === selectedId) || installations[0];

  return (
    <div className="mc-profile-tab-container">
      <div className="mc-table-box">
        <div className="mc-table-header">
          <div className="mc-table-header-cell" style={{ width: 220 }}>
            Profile Name
          </div>
          <div className="mc-table-header-cell" style={{ width: 180 }}>
            Version
          </div>
          <div className="mc-table-header-cell">Game Directory</div>
        </div>

        <div className="mc-table-body">
          {installations.map((inst) => {
            const isSelected = inst.id === selectedId;
            const versionDisplay =
              inst.versionId === 'latest-release'
                ? 'Use Latest Version'
                : inst.versionId;
            const dirDisplay = inst.gameDirectory || '(Default)';

            return (
              <div
                key={inst.id}
                className={`mc-table-row ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelect(inst.id)}
                onDoubleClick={() => {
                  onSelect(inst.id);
                  onEditProfile(inst);
                }}
              >
                <div className="mc-table-cell" style={{ width: 220 }}>
                  {inst.name}
                </div>
                <div className="mc-table-cell" style={{ width: 180 }}>
                  {versionDisplay}
                </div>
                <div
                  className="mc-table-cell"
                  style={{
                    flex: 1,
                    color: isSelected ? '#ffffff' : '#595959',
                  }}
                >
                  {dirDisplay}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'row', gap: 8 }}>
        <button
          className="mc-btn"
          style={{ width: 95, height: 23 }}
          onClick={onAddProfile}
        >
          Add Profile
        </button>

        <button
          className="mc-btn"
          style={{ width: 95, height: 23 }}
          onClick={() => activeProfile && onEditProfile(activeProfile)}
        >
          Edit Profile
        </button>

        <button
          className="mc-btn"
          style={{ width: 95, height: 23 }}
          disabled={installations.length <= 1}
          onClick={() => activeProfile && onDeleteProfile(activeProfile.id)}
        >
          Delete Profile
        </button>

        <div style={{ flex: 1 }} />

        <button
          className="mc-btn"
          style={{ width: 125, height: 23 }}
          onClick={onOpenJavaManager}
        >
          Java Runtimes...
        </button>
      </div>
    </div>
  );
};
