import 'server-only';
import type {
  GuestRootDto,
  MeDto,
  OAuthRequestDto,
  SetupStatusDto,
  ShareLinkInfoDto,
} from '@jotion/shared';
import { cookies } from 'next/headers';

const API_URL = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

/** Serverseitiger API-Aufruf mit dem Session-Cookie des Browsers. */
async function serverFetch(path: string): Promise<Response | null> {
  const cookie = (await cookies()).toString();
  try {
    return await fetch(`${API_URL}/api${path}`, {
      headers: cookie ? { cookie } : {},
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return null;
  }
}

export async function getMe(): Promise<MeDto | null> {
  const res = await serverFetch('/auth/me');
  return res?.ok ? ((await res.json()) as MeDto) : null;
}

export async function getSetupStatus(): Promise<SetupStatusDto | null> {
  const res = await serverFetch('/auth/setup-status');
  return res?.ok ? ((await res.json()) as SetupStatusDto) : null;
}

/** 1.3.6: Server-Einladungslink noch gültig? */
export async function serverInviteValid(code: string): Promise<boolean> {
  if (!/^[\w-]{20,200}$/.test(code)) return false;
  const res = await serverFetch(`/auth/server-invites/${encodeURIComponent(code)}`);
  return Boolean(res?.ok);
}

/** 1.3.8: Angemeldetes Konto ohne Gastzugänge (Gäste zählen auf Login- und Einladungsseiten nicht) */
export async function getAccount(): Promise<MeDto | null> {
  const me = await getMe();
  return me && !me.user.isGuest ? me : null;
}

/** 1.3.8: Geteilte Einstiegsseiten eines Gasts */
export async function getGuestRoots(workspaceId: string): Promise<GuestRootDto[]> {
  const res = await serverFetch(`/share/guest/workspaces/${encodeURIComponent(workspaceId)}/roots`);
  return res?.ok ? ((await res.json()) as GuestRootDto[]) : [];
}

/** 1.3.8: Vorschau eines Freigabelinks (mit den Cookies dieses Browsers) */
export async function getShareInfo(token: string): Promise<ShareLinkInfoDto | null> {
  if (!/^[\w-]{10,200}$/.test(token)) return null;
  const res = await serverFetch(`/share/${encodeURIComponent(token)}`);
  return res?.ok ? ((await res.json()) as ShareLinkInfoDto) : null;
}

/** Anfrage eines KI-Programms für die Zustimmungsseite; Text bei ungültiger Anfrage */
export async function getOAuthRequest(query: string): Promise<OAuthRequestDto | string | null> {
  const res = await serverFetch(`/oauth/authorize?${query}`);
  if (res?.ok) return (await res.json()) as OAuthRequestDto;
  const body = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? null;
}

/** Zuletzt genutzter Workspace, sonst der erste; null ohne Mitgliedschaft */
export async function currentWorkspace(me: MeDto): Promise<string | null> {
  const last = (await cookies()).get('jotion-ws')?.value;
  return (me.workspaces.find((w) => w.id === last) ?? me.workspaces[0])?.id ?? null;
}
