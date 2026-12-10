/**
 * Simplified brand-faithful marks for Data Connections.
 * Colors follow each product's public mark. Shapes are original, not logo traces.
 */

import type { CSSProperties, ReactElement } from 'react';
import { DATA_CONNECTION_PROVIDERS } from '@shared/dataConnections';

interface Mark {
  bg: string;
  fg: string;
  /** One or more path `d` strings, filled, on a 40 unit tile. */
  paths: string[];
}

const MARKS: Record<string, Mark> = {
  snowflake: { bg: '#29B5E8', fg: '#FFFFFF', paths: ['M20 6l2.2 3.8L26 11l-3.8 2.2L20 17l-2.2-3.8L14 11l3.8-1.2L20 6zm0 17l2.2 3.8L26 28l-3.8 2.2L20 34l-2.2-3.8L14 28l3.8-1.2L20 23zM8 16l3.8 2.2L14 22l-2.2 3.8L8 28l-3.8-2.2L2 22l2.2-3.8L8 16zm24 0l3.8 2.2L38 22l-2.2 3.8L32 28l-3.8-2.2L26 22l2.2-3.8L32 16z'] },
  domo: { bg: '#99C93D', fg: '#1A1A1A', paths: ['M10 26c0-6 4.5-11 10-11s10 5 10 11H10zm4-12a3 3 0 1 1 6 0 3 3 0 0 1-6 0zm8 1a2.2 2.2 0 1 1 4.4 0 2.2 2.2 0 0 1-4.4 0z'] },
  postgresql: { bg: '#336791', fg: '#FFFFFF', paths: ['M20 7c6 0 10 4 10 9 0 6-4 8-6 10 1 3-1 6-4 6-2 0-3-1-4-3-1 2-2 3-4 3-3 0-5-3-4-6-2-2-6-4-6-10 0-5 4-9 10-9h8z'] },
  mysql: { bg: '#00758F', fg: '#F29111', paths: ['M12 28c2-8 6-14 12-18 2 4 2 8 0 12 3-2 6-2 8 1-4 2-8 6-10 11-2-2-6-4-10-6z'] },
  mongodb: { bg: '#001E2B', fg: '#00ED64', paths: ['M20 6c2 6 6 10 6 16 0 5-3 9-6 12-3-3-6-7-6-12 0-6 4-10 6-16z'] },
  'generic-sql': { bg: '#1B7A32', fg: '#FAFAF8', paths: ['M8 12h24v4H8zm0 6h24v4H8zm0 6h16v4H8z'] },
  'progress-openedge': { bg: '#F15A29', fg: '#FFFFFF', paths: ['M8 10h24v6H8zm0 8h16v12H8z'] },
  bigquery: { bg: '#4385F4', fg: '#FFFFFF', paths: ['M12 12h7v7h-7zm9 0h7v7h-7zM12 21h7v7h-7zm9 0h7v7h-7z'] },
  redshift: { bg: '#8C4FFF', fg: '#FFFFFF', paths: ['M20 8l10 6v12l-10 6-10-6V14l10-6z'] },
  databricks: { bg: '#FF3621', fg: '#FFFFFF', paths: ['M11 22l9-12 9 12H11z'] },
  mssql: { bg: '#CC2927', fg: '#FFFFFF', paths: ['M10 10h8v20H10zm12 4h8v16h-8z'] },
  oracle: { bg: '#C74634', fg: '#FFFFFF', paths: ['M12 16h16c4 0 6 2 6 4s-2 4-6 4H12c-4 0-6-2-6-4s2-4 6-4z'] },
  synapse: { bg: '#0078D4', fg: '#FFFFFF', paths: ['M8 20h8l4-8 4 16 4-8h4'] },
  clickhouse: { bg: '#F7C948', fg: '#111111', paths: ['M10 28V12h6v10h8V12h6v16H10z'] },
  elasticsearch: { bg: '#FEC514', fg: '#101010', paths: ['M20 8a10 10 0 1 0 .1 0zM20 14v12'] },
  tableau: { bg: '#E97627', fg: '#FFFFFF', paths: ['M18 8h4v10h10v4H22v10h-4V22H8v-4h10V8z'] },
  powerbi: { bg: '#F2C811', fg: '#111111', paths: ['M10 22h5v8h-5zm7-6h5v14h-5zm7-6h5v20h-5z'] },
  looker: { bg: '#4285F4', fg: '#FFFFFF', paths: ['M12 26c4-8 12-8 16 0-4 2-12 2-16 0zm6-12a3 3 0 1 1 6 0 3 3 0 0 1-6 0z'] },
  motherduck: { bg: '#FFD000', fg: '#1A1A1A', paths: ['M10 22c0-6 4-10 10-10s10 4 10 10c-3 2-7 3-10 3s-7-1-10-3z'] },
  trino: { bg: '#DD00A1', fg: '#FFFFFF', paths: ['M14 10h12l-4 8h8L16 32l2-10h-8l4-12z'] }
};

const tile: CSSProperties = { display: 'block', flexShrink: 0 };

export function DataConnectionIcon({ id, size = 40 }: { id: string; size?: number }): ReactElement {
  const mark = MARKS[id] ?? { bg: '#62656B', fg: '#FAFAF8', paths: ['M8 12h24v4H8zm0 6h24v4H8zm0 6h16v4H8z'] };
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" style={tile}>
      <rect width="40" height="40" rx="8" fill={mark.bg} />
      {mark.paths.map((d) => <path key={d} d={d} fill={mark.fg} />)}
    </svg>
  );
}

export function dataConnectionIconIds(): readonly string[] {
  return DATA_CONNECTION_PROVIDERS;
}
