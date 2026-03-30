#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const srcLocales = path.join(projectRoot, 'src', 'locales');
const distLocales = path.join(projectRoot, 'dist', 'locales');

// Create dist/locales directory if it doesn't exist
if (!fs.existsSync(distLocales)) {
  fs.mkdirSync(distLocales, { recursive: true });
}

// Copy all JSON files from src/locales to dist/locales
if (fs.existsSync(srcLocales)) {
  const files = fs.readdirSync(srcLocales);
  files.forEach((file) => {
    const srcFile = path.join(srcLocales, file);
    const distFile = path.join(distLocales, file);
    fs.copyFileSync(srcFile, distFile);
  });
  console.log('✓ Locales copied successfully');
} else {
  console.warn('⚠ src/locales directory not found');
}
