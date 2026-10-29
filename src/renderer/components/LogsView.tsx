import React, { useEffect, useRef, useState } from 'react';
import { LogMessage } from '../../shared/types';

interface LogsViewProps {
  logs: LogMessage[];
  onCopyLogs: (text: string) => void;
  onClearLogs: () => void;
}

export const LogsView: React.FC<LogsViewProps> = ({
  logs,
  onCopyLogs,
  onClearLogs,
}) => {
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'auto' });
    }
  }, [logs.length, autoScroll]);

  const handleCopy = () => {
    const formatted = logs
      .map((l) => `[${l.formattedTimestamp}] [${l.source}/${l.level}] ${l.message}`)
      .join('\n');
    onCopyLogs(formatted);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="mc-logs-container">
      <div className="mc-logs-console">
        {logs.map((log) => (
          <div key={log.id} className="mc-log-line">
            <span className="mc-log-time">[{log.formattedTimestamp}]</span>
            <span className={`mc-log-tag ${log.level}`}>
              [{log.source}/{log.level}]
            </span>
            <span className="mc-log-msg">{log.message}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="mc-logs-toolbar">
        <button
          className="mc-btn"
          style={{ width: 140, height: 23 }}
          onClick={handleCopy}
        >
          {copied ? 'Copied!' : 'Copy to Clipboard'}
        </button>

        <button
          className="mc-btn"
          style={{ width: 90, height: 23 }}
          onClick={onClearLogs}
        >
          Clear Log
        </button>

        <label
          className="mc-checkbox-label"
          style={{ marginLeft: 8 }}
          onClick={() => setAutoScroll((v) => !v)}
        >
          <span className="mc-checkbox-box">{autoScroll ? '✓' : ''}</span>
          <span>Auto-scroll</span>
        </label>

        <div style={{ flex: 1 }} />

        <span style={{ color: '#666666', fontSize: 11 }}>{logs.length} lines</span>
      </div>
    </div>
  );
};
