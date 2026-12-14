'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');
const stats = loadTs('src/shared/taskStats.ts');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');

test('cpu, process trees, and GPU text become task manager numbers', () => {
  assert.equal(stats.cpuPercent(null, { idle: 10, total: 100 }), null);
  assert.equal(stats.cpuPercent({ idle: 10, total: 100 }, { idle: 20, total: 200 }), 90);
  assert.equal(stats.cpuPercent({ idle: 50, total: 100 }, { idle: 50, total: 100 }), null);
  const folded = stats.foldCpuTimes([{ times: { user: 1, nice: 2, sys: 3, idle: 4, irq: 5 } }]);
  assert.equal(folded.idle, 4);
  assert.equal(folded.total, 15);

  const rows = stats.parsePsRows('  10   1  100\n  11  10  50\nnoise\n');
  assert.equal(rows.length, 2);
  assert.equal(stats.rssOfTree(rows, 10), 150 * 1024);
  assert.equal(stats.rssOfTree(rows, 11), 50 * 1024);
  assert.equal(stats.rssOfTree(rows, 99), null);

  const gpu = '"In use system memory (driver)"=0,"Alloc system memory"=18876612608,"In use system memory"=2450735104';
  assert.equal(stats.parseIoregInUseBytes(gpu), 2450735104);
  assert.equal(stats.parseIoregInUseBytes('no gpu'), null);
  const nvidia = stats.parseNvidiaSmi('512, 8192\n256, 8192\n');
  assert.equal(nvidia.usedBytes, 768 * 1024 * 1024);
  assert.equal(nvidia.totalBytes, 16384 * 1024 * 1024);
  assert.equal(stats.parseNvidiaSmi('not a gpu'), null);

  const dedicated = stats.vramReading({
    nvidia: { usedBytes: 4, totalBytes: 10 },
    appleInUseBytes: 99,
    freeBytes: 3,
    modelBytes: 2
  });
  assert.equal(dedicated.kind, 'dedicated');
  assert.equal(dedicated.usedBytes, 4);
  assert.equal(dedicated.availableBytes, 6);
  assert.equal(dedicated.totalBytes, 10);

  const unified = stats.vramReading({ nvidia: null, appleInUseBytes: 8, freeBytes: 20, modelBytes: 5 });
  assert.equal(unified.kind, 'unified');
  assert.equal(unified.usedBytes, 8);
  assert.equal(unified.availableBytes, 20);
  assert.equal(unified.totalBytes, null);

  const fromModel = stats.vramReading({ nvidia: null, appleInUseBytes: null, freeBytes: 12, modelBytes: 6 });
  assert.equal(fromModel.kind, 'unified');
  assert.equal(fromModel.usedBytes, 6);
  assert.equal(stats.vramReading({ nvidia: null, appleInUseBytes: null, freeBytes: 12, modelBytes: null }).kind, 'unknown');

  const processes = stats.toTaskProcesses(
    [{ pid: 1, type: 'Browser', cpuPercent: 2, workingSetKb: 100 }, { pid: 2, type: 'GPU', serviceName: 'GPU', cpuPercent: 1, workingSetKb: 400 }],
    { pid: 9, name: 'Qwen', ramBytes: 900 * 1024 }
  );
  assert.equal(processes[0].kind, 'model');
  assert.equal(processes[0].ramBytes, 900 * 1024);
  assert.equal(stats.sumAppRam(processes), 500 * 1024);
  assert.equal(stats.formatBytes(1536 * 1024 * 1024), '1.5 GB');
  assert.equal(stats.formatBytes(12.5 * 1024 * 1024 * 1024), '12.5 GB');
  assert.equal(stats.formatBytes(500 * 1024 * 1024), '500 MB');
  assert.equal(stats.formatBytes(512 * 1024), '512 KB');
  assert.equal(stats.formatPercent(9.96), '10%');
  assert.equal(stats.formatPercent(3.24), '3.2%');
  assert.equal(stats.sharePercent(25, 100), 25);
  assert.equal(stats.vramPercent(dedicated), 40);
});

test('the task manager button sits beside the console and opens the same panel', () => {
  const bar = read('src/renderer/src/shell/BottomBar.tsx');
  const app = read('src/renderer/src/App.tsx');
  const button = bar.indexOf('<TaskManagerButton />');
  const consoleButton = bar.indexOf('<ConsoleButton />');
  assert.ok(button !== -1 && consoleButton !== -1 && button < consoleButton);
  assert.match(app, /\{taskManagerOpen && <TaskManager \/>\}/);
  assert.match(app, /\{localConsoleOpen && <LocalConsole \/>\}/);
  assert.match(bar, /setLocalConsoleOpen\(false\)/);
  assert.match(bar, /setTaskManagerOpen\(false\)/);
});
