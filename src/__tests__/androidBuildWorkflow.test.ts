import fs from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../..');
const WORKFLOW_PATH = path.join(REPO_ROOT, '.github/workflows/android-build.yml');

interface WorkflowStep {
  name: string;
  body: string;
}

function getBuildSteps(workflowContent: string): WorkflowStep[] {
  const buildHeaderMatch = /^  build:\r?\n/m.exec(workflowContent);
  if (!buildHeaderMatch) {
    throw new Error('Could not find build job in android-build.yml');
  }

  const afterHeader = workflowContent.slice(buildHeaderMatch.index + buildHeaderMatch[0].length);
  const nextJobMatch = /^  \S/m.exec(afterHeader);
  const buildSection = nextJobMatch ? afterHeader.slice(0, nextJobMatch.index) : afterHeader;

  const stepsMatch = /^    steps:\r?\n/m.exec(buildSection);
  if (!stepsMatch) {
    throw new Error('Could not find steps under build job in android-build.yml');
  }

  const stepsBlock = buildSection.slice(stepsMatch.index + stepsMatch[0].length);
  const rawSteps = stepsBlock
    .split(/(?=^      - name: )/m)
    .filter((s) => s.trim().startsWith('- name:'));

  return rawSteps.map((raw) => {
    const nameMatch = raw.match(/^\s*- name:\s*(.+)$/m);
    return {
      name: nameMatch ? nameMatch[1].trim() : '',
      body: raw,
    };
  });
}

function extractHashFilesPatterns(stepBody: string): string[] {
  const hashFilesMatch = stepBody.match(/hashFiles\(([^)]+)\)/);
  if (!hashFilesMatch) {
    return [];
  }
  const patterns: string[] = [];
  const patternRegex = /'([^']+)'|"([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = patternRegex.exec(hashFilesMatch[1])) !== null) {
    patterns.push(match[1] ?? match[2]);
  }
  return patterns;
}

describe('Android APK Build workflow Gradle caching', () => {
  const workflowContent = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  const buildSteps = getBuildSteps(workflowContent);

  it('caches Gradle after npm ci and expo prebuild, and before assembling the APK', () => {
    const installIdx = buildSteps.findIndex((s) => /\bnpm ci\b/.test(s.body));
    const prebuildIdx = buildSteps.findIndex((s) => /\bexpo prebuild\b/.test(s.body));
    const cacheGradleIdx = buildSteps.findIndex(
      (s) => s.name === 'Cache Gradle' && /actions\/cache@/.test(s.body)
    );
    const buildApkIdx = buildSteps.findIndex((s) => /\.\/gradlew\s+assembleRelease/.test(s.body));

    expect(installIdx).toBeGreaterThanOrEqual(0);
    expect(prebuildIdx).toBeGreaterThan(installIdx);
    expect(cacheGradleIdx).toBeGreaterThan(prebuildIdx);
    expect(buildApkIdx).toBeGreaterThan(cacheGradleIdx);
  });

  it('computes a non-empty Gradle cache key from generated Android Gradle files and package-lock.json', () => {
    const cacheStep = buildSteps.find((s) => s.name === 'Cache Gradle');
    expect(cacheStep).toBeDefined();

    const keyMatch = cacheStep!.body.match(/^\s*key:\s*(.+)$/m);
    expect(keyMatch).not.toBeNull();
    expect(keyMatch![1]).toContain('${{ runner.os }}-gradle-');
    expect(keyMatch![1]).toContain('hashFiles(');

    const patterns = extractHashFilesPatterns(keyMatch![1]);
    expect(patterns).toContain('android/**/*.gradle*');
    expect(patterns).toContain('android/gradle.properties');
    expect(patterns).toContain('android/gradle/wrapper/gradle-wrapper.properties');
    expect(patterns).toContain('package-lock.json');

    // Every non-generated file pattern must exist in the repository so hashFiles is never empty.
    const staticPatterns = patterns.filter((p) => !p.startsWith('android/'));
    expect(staticPatterns.length).toBeGreaterThan(0);
    for (const relPath of staticPatterns) {
      expect(fs.existsSync(path.join(REPO_ROOT, relPath))).toBe(true);
    }

    // Fallback restore-keys allow reusing the nearest prior cache when dependencies change.
    expect(cacheStep!.body).toMatch(/restore-keys:\s*\|\s*\n\s*\$\{\{\s*runner\.os\s*\}\}-gradle-/);
  });
});
