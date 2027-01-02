import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function collectDomainProductionFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectDomainProductionFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Clean Architecture Boundaries (Fitness Function)', () => {
  const domainRoot = resolve(__dirname);
  const domainFiles = collectDomainProductionFiles(domainRoot);

  it('guarantees src/domain never imports from infrastructure, storage, native, ui, or Capacitor', () => {
    expect(domainFiles.length).toBeGreaterThan(10);

    const forbiddenImports: string[] = [];
    const importRegex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

    for (const filePath of domainFiles) {
      const content = readFileSync(filePath, 'utf8');
      for (const match of content.matchAll(importRegex)) {
        const specifier = match[1]!;
        if (
          specifier.includes('/infrastructure') ||
          specifier.includes('/storage') ||
          specifier.includes('/native') ||
          specifier.includes('/ui') ||
          specifier.startsWith('@capacitor/')
        ) {
          forbiddenImports.push(`${filePath} -> ${specifier}`);
        }
      }
    }

    expect(forbiddenImports).toEqual([]);
  });

  it('guarantees src/domain stays free of DOM globals and presentation-only identifiers', () => {
    const violations: string[] = [];
    const forbiddenPatterns: ReadonlyArray<{ readonly label: string; readonly regex: RegExp }> = [
      { label: 'DOM document access', regex: /\bdocument\./ },
      { label: 'DOM window access', regex: /\bwindow\./ },
      { label: 'HTMLElement type', regex: /\bHTMLElement\b/ },
      { label: 'UI ModalId enum', regex: /\bModalId\b/ },
      { label: 'UI TabId enum', regex: /\bTabId\b/ },
      { label: 'CSS bar width property', regex: /\bbar(Daily|Goals)Width\b/ },
    ];

    for (const filePath of domainFiles) {
      const content = readFileSync(filePath, 'utf8');
      for (const rule of forbiddenPatterns) {
        if (rule.regex.test(content)) {
          violations.push(`${filePath}: ${rule.label}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
