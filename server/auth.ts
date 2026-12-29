import crypto from 'node:crypto';
import type {Request, Response, NextFunction} from 'express';
import {getDb} from './db.ts';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 dias

interface TokenPayload {
  uid: string;
  email: string;
  ver: number;
  exp: number;
}

interface CachedUserAuth {
  tokenVersion: number;
  dataVersion: number;
  expiresAt: number;
}

// Cache em memória de vida curta para economizar leituras no Turso.
// Invalidado imediatamente quando a senha muda ou ocorre escrita.
const userAuthCache = new Map<string, CachedUserAuth>();
const CACHE_TTL_MS = 45_000;

export function invalidateUserCache(userId: string): void {
  userAuthCache.delete(userId);
}

export function setUserCacheVersion(userId: string, tokenVersion: number, dataVersion: number): void {
  userAuthCache.set(userId, {
    tokenVersion,
    dataVersion,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(password, salt, keyBuf.length, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function signSessionToken(uid: string, email: string, tokenVersion: number): string {
  const payload: TokenPayload = {
    uid,
    email,
    ver: tokenVersion,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.uid || !payload.email || typeof payload.ver !== 'number' || typeof payload.exp !== 'number') {
      return null;
    }
    if (Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  auth?: {
    userId: string;
    email: string;
    dataVersion: number;
  };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Sessão ausente ou expirada. Faça login novamente.'});
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({error: 'Token inválido ou expirado. Faça login novamente.'});
    return;
  }

  try {
    const cached = userAuthCache.get(payload.uid);
    if (cached && cached.expiresAt > Date.now()) {
      if (cached.tokenVersion !== payload.ver) {
        res.status(401).json({error: 'Sessão invalidada após alteração de senha. Entre novamente.'});
        return;
      }
      req.auth = {
        userId: payload.uid,
        email: payload.email,
        dataVersion: cached.dataVersion,
      };
      next();
      return;
    }

    const db = getDb();
    const rs = await db.execute({
      sql: 'SELECT token_version, data_version FROM users WHERE id = ? LIMIT 1',
      args: [payload.uid],
    });
    const row = rs.rows[0];
    if (!row) {
      res.status(401).json({error: 'Conta não encontrada.'});
      return;
    }
    const tokenVersion = Number(row.token_version ?? 1);
    const dataVersion = Number(row.data_version ?? 1);
    setUserCacheVersion(payload.uid, tokenVersion, dataVersion);

    if (tokenVersion !== payload.ver) {
      res.status(401).json({error: 'Sessão invalidada após alteração de senha. Entre novamente.'});
      return;
    }

    req.auth = {
      userId: payload.uid,
      email: payload.email,
      dataVersion,
    };
    next();
  } catch {
    res.status(500).json({error: 'Erro ao validar sessão.'});
  }
}

// Limitador leve em memória para proteger login/cadastro contra abuso
const rateBuckets = new Map<string, {count: number; resetAt: number}>();

export function authRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'local';
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, {count: 1, resetAt: now + 60_000});
    next();
    return;
  }
  bucket.count += 1;
  if (bucket.count > 30) {
    res.status(429).json({error: 'Muitas tentativas. Aguarde um minuto e tente novamente.'});
    return;
  }
  next();
}
