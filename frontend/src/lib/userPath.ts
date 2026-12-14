export function userEditPath(username: string): string {
  return `/users/${encodeURIComponent(username)}/edit`;
}

export function usernameFromPath(pathname: string, routeUsername: string | undefined): string | undefined {
  if (routeUsername === undefined) return undefined;
  // Decode the raw segment once to preserve a literal %2F in a username.
  try {
    return decodeURIComponent(pathname.split("/")[2]);
  } catch {
    return routeUsername;
  }
}
