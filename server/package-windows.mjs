import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { binary } from './build.mjs'

if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Use a Windows x64 build host.')
mkdirSync('release', { recursive: true })
const staging = mkdtempSync(resolve('release', 'package-'))
const root = join(staging, 'Openbox')
try {
  mkdirSync(join(root, 'runtime'), { recursive: true })
  mkdirSync(join(root, 'server'))
  copyFileSync(process.execPath, join(root, 'runtime/node.exe'))
  copyFileSync(binary, join(root, 'runtime/parser.exe'))
  for (const name of [
    'build.mjs',
    'index.mjs',
    'example.json.gz',
    'faceit.mjs',
    'workspace.mjs',
    'teams.mjs',
    'team-api.mjs',
    'analyst.mjs',
  ])
    copyFileSync(join('server', name), join(root, 'server', name))
  cpSync('node_modules/ws', join(root, 'node_modules', 'ws'), { recursive: true })
  cpSync('dist', join(root, 'dist'), { recursive: true })
  for (const file of ['README.md', 'RESEARCH.md', 'TEAMS.md']) copyFileSync(file, join(root, file))
  writeFileSync(
    join(root, 'Openbox.cmd'),
    [
      '@echo off',
      'cd /d "%~dp0"',
      'title Openbox',
      'echo Keep this window open while reviewing demos.',
      '"runtime\\node.exe" server\\index.mjs --open',
      'if errorlevel 1 pause',
      '',
    ].join('\r\n'),
  )
  writeFileSync(
    join(root, 'START HERE.txt'),
    [
      'Openbox for Windows x64 | Local preview',
      'Extract the entire folder to a writable location. Double-click Openbox.cmd.',
      'Keep the console open while using the viewer. Press Ctrl+C to stop it.',
      'The .data folder holds your local database, audio and imports. Keep it when updating.',
      'To move an existing installation, close Openbox before copying its entire .data folder.',
      'Review backups exclude demos and audio. Keep separate copies of your media.',
      'The TeamSpeak plugin is optional and installed separately. See README.md.',
      'Includes Node ' + process.version + ' and the Openbox parser. Local testing only.',
    ].join('\r\n'),
  )
  writeFileSync(
    join(root, 'Team host.cmd'),
    ['@echo off', 'cd /d "%~dp0"', '"runtime\\node.exe" server\\teams.mjs', 'pause', ''].join('\r\n'),
  )
  const zip = resolve('release', 'Openbox-Monochrome-Windows-x64.zip')
  execFileSync('tar.exe', ['-a', '-cf', join(staging, 'bundle.zip'), '-C', staging, 'Openbox'], {
    windowsHide: true,
  })
  renameSync(join(staging, 'bundle.zip'), zip)
  console.log(zip)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
