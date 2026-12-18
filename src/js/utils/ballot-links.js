export function canonicalBallotPath(key) {
  return '/ballot/' + encodeURIComponent(String(key || '').trim());
}

export function canonicalBallotUrl(origin, key) {
  return String(origin || '').replace(/\/+$/, '') + canonicalBallotPath(key);
}

export function canonicalBallotKey(pathname) {
  var match = String(pathname || '').match(/^\/ballot\/([^/]+)\/?$/);
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch (_error) {
    return null;
  }
}

export function canonicalResultsPath(key) {
  return '/results/' + encodeURIComponent(String(key || '').trim());
}

export function canonicalResultsUrl(origin, key) {
  return String(origin || '').replace(/\/+$/, '') + canonicalResultsPath(key);
}

export function canonicalResultsKey(pathname) {
  var match = String(pathname || '').match(/^\/results\/([^/]+)\/?$/);
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch (_error) {
    return null;
  }
}

export function canonicalAccessiblePath(key) {
  return '/ballot/accessible/' + encodeURIComponent(String(key || '').trim());
}

export function canonicalAccessibleUrl(origin, key) {
  return String(origin || '').replace(/\/+$/, '') + canonicalAccessiblePath(key);
}

export function canonicalAccessibleKey(pathname) {
  var match = String(pathname || '').match(/^\/ballot\/accessible\/([^/]+)\/?$/);
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch (_error) {
    return null;
  }
}

export function isLegacyBallotPath(pathname, key) {
  return String(pathname || '') === '/' + encodeURIComponent(String(key || '').trim());
}
