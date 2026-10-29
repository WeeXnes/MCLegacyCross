import { LogLevel, LogMessage } from '../shared/types';
import crypto from 'crypto';

type LogListener = (msg: LogMessage) => void;

export class LauncherLogger {
  private static instance: LauncherLogger;
  private logs: LogMessage[] = [];
  private listeners: Set<LogListener> = new Set();
  private maxLogs = 2000;

  private constructor() {
    this.log(
      `MCLegacy 1.6.89 initialized on ${process.platform} (${process.arch})`,
      'INFO',
      'Launcher'
    );
  }

  public static get shared(): LauncherLogger {
    if (!LauncherLogger.instance) {
      LauncherLogger.instance = new LauncherLogger();
    }
    return LauncherLogger.instance;
  }

  public log(message: string, level: LogLevel = 'INFO', source: string = 'Launcher'): LogMessage {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const ms = String(now.getMilliseconds()).padStart(3, '0');
    const formattedTimestamp = `${hh}:${mm}:${ss}.${ms}`;

    const entry: LogMessage = {
      id: crypto.randomUUID(),
      timestamp: now.toISOString(),
      formattedTimestamp,
      source,
      level,
      message,
    };

    this.logs.push(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }

    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        // Ignore listener error
      }
    }

    return entry;
  }

  public getLogs(): LogMessage[] {
    return [...this.logs];
  }

  public clear(): void {
    this.logs = [];
  }

  public exportLogsAsString(): string {
    return this.logs
      .map((l) => `[${l.formattedTimestamp}] [${l.source}/${l.level}] ${l.message}`)
      .join('\n');
  }

  public subscribe(listener: LogListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
