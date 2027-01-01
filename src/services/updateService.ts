import type {
  GitHubRelease,
  GitHubReleaseAsset,
  UpdateCheckResult,
} from '../types';

const RELEASES_URL =
  'https://api.github.com/repos/shawnkyzer/music-festival-scheduler/releases/latest';

const VERSION_PATTERN =
  /^(\d+(?:\.\d+)*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

interface ParsedVersion {
  core: number[];
  prerelease: string[];
}

export function normalizeVersion(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('v') || trimmed.startsWith('V') ? trimmed.slice(1) : trimmed;
}

function parseVersion(version: string): ParsedVersion {
  const normalized = normalizeVersion(version);
  const match = VERSION_PATTERN.exec(normalized);
  if (!match) {
    throw new Error(`Invalid version string: "${version}"`);
  }

  return {
    core: match[1].split('.').map((part) => Number(part)),
    prerelease: match[2] ? match[2].split('.') : [],
  };
}

/**
 * Compares two semantic version strings numerically.
 * Returns -1 if a < b, 0 if a === b, and 1 if a > b.
 */
export function compareVersions(a: string, b: string): number {
  const parsedA = parseVersion(a);
  const parsedB = parseVersion(b);

  const coreLength = Math.max(parsedA.core.length, parsedB.core.length);
  for (let i = 0; i < coreLength; i++) {
    const partA = parsedA.core[i] ?? 0;
    const partB = parsedB.core[i] ?? 0;
    if (partA !== partB) {
      return partA > partB ? 1 : -1;
    }
  }

  const preA = parsedA.prerelease;
  const preB = parsedB.prerelease;

  if (preA.length === 0 && preB.length === 0) return 0;
  if (preA.length === 0) return 1;
  if (preB.length === 0) return -1;

  const sharedLength = Math.min(preA.length, preB.length);
  for (let i = 0; i < sharedLength; i++) {
    const idA = preA[i];
    const idB = preB[i];
    if (idA === idB) continue;

    const isNumA = /^\d+$/.test(idA);
    const isNumB = /^\d+$/.test(idB);

    if (isNumA && isNumB) {
      const diff = Number(idA) - Number(idB);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (isNumA) {
      return -1;
    } else if (isNumB) {
      return 1;
    } else {
      return idA < idB ? -1 : 1;
    }
  }

  if (preA.length !== preB.length) {
    return preA.length > preB.length ? 1 : -1;
  }

  return 0;
}

export function findApkAsset(release: GitHubRelease): GitHubReleaseAsset | null {
  return release.assets.find((a) => a.name.endsWith('.apk')) ?? null;
}

export async function checkForUpdate(currentVersion: string): Promise<UpdateCheckResult> {
  let response: Response;
  try {
    response = await fetch(RELEASES_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });
  } catch {
    return {
      status: 'error',
      latestVersion: null,
      downloadUrl: null,
      error: 'No internet connection. Please try again.',
    };
  }

  if (!response.ok) {
    return {
      status: 'error',
      latestVersion: null,
      downloadUrl: null,
      error: 'Could not check for updates. Please try again later.',
    };
  }

  let release: GitHubRelease;
  try {
    release = (await response.json()) as GitHubRelease;
  } catch {
    return {
      status: 'error',
      latestVersion: null,
      downloadUrl: null,
      error: 'Could not check for updates. Please try again later.',
    };
  }

  const latestVersion = normalizeVersion(release.tag_name ?? '');

  let versionComparison: number;
  try {
    versionComparison = compareVersions(latestVersion, currentVersion);
  } catch {
    return {
      status: 'error',
      latestVersion: null,
      downloadUrl: null,
      error: 'Could not check for updates. Please try again later.',
    };
  }

  if (versionComparison <= 0) {
    return { status: 'up_to_date', latestVersion, downloadUrl: null, error: null };
  }

  const asset = findApkAsset(release);
  if (!asset) {
    return {
      status: 'error',
      latestVersion,
      downloadUrl: null,
      error: 'Update available but APK not found in release assets.',
    };
  }

  return {
    status: 'update_available',
    latestVersion,
    downloadUrl: asset.browser_download_url,
    error: null,
  };
}
