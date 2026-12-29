import type {WorkspaceData} from './types';

// Token mantido exclusivamente em memória JS (sem localStorage/sessionStorage)
let memoryToken: string | null = null;
let lastWorkspaceEtag: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  if (!token) {
    lastWorkspaceEtag = null;
  }
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    etag?: string | null;
  } = {},
): Promise<{data: T | null; status: number; etag: string | null}> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  if (options.etag) {
    headers['If-None-Match'] = options.etag;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 304) {
    return {data: null, status: 304, etag: res.headers.get('etag') || options.etag || null};
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof json.error === 'string' ? json.error : 'Não foi possível concluir a operação.';
    throw new ApiError(msg, res.status);
  }

  return {
    data: json as T,
    status: res.status,
    etag: res.headers.get('etag'),
  };
}

export async function fetchWorkspaceConditional(): Promise<{
  workspace: WorkspaceData | null;
  notModified: boolean;
}> {
  const result = await apiRequest<WorkspaceData>('/api/workspace', {
    method: 'GET',
    etag: lastWorkspaceEtag,
  });
  if (result.etag) {
    lastWorkspaceEtag = result.etag;
  }
  if (result.status === 304) {
    return {workspace: null, notModified: true};
  }
  return {workspace: result.data, notModified: false};
}

export function rememberWorkspaceVersion(version: number): void {
  lastWorkspaceEtag = `"v${version}"`;
}
