import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, statSync, realpathSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateSchedule } from './lib/schedule.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const MAX_JSON_BYTES = 256 * 1024;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const positiveId = (value) => Number.isSafeInteger(value) && value > 0;
const assertId = (value, label = 'ID') => { if (!positiveId(value)) fail(400, `${label} 无效`); return value; };
const text = (value, label, max) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(400, `${label} 必须为 1-${max} 个字符`);
  return value.trim();
};
const integer = (value, label, max = 99) => {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) fail(400, `${label} 无效`);
  return value;
};
const uniqueIds = (value, min = 1) => {
  if (!Array.isArray(value) || value.length < min || value.length > 100 || !value.every(positiveId) || new Set(value).size !== value.length) fail(400, '用户 ID 列表无效或有重复');
  return value;
};
const publicUser = (row) => ({ id: row.id, username: row.username, displayName: row.display_name, role: row.role });
const now = () => Math.floor(Date.now() / 1000);
const passwordHash = (password) => {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex')}`;
};
const checkPassword = (password, stored) => {
  const [algorithm, salt, hash] = stored.split('$');
  if (algorithm !== 'scrypt' || !/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{128}$/.test(hash)) return false;
  const expected = Buffer.from(hash, 'hex');
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, 'hex'), expected.length), expected);
};
const validatePassword = (value) => {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128 || Buffer.byteLength(value, 'utf8') > 512) fail(400, '密码需为 8-128 个字符');
  return value;
};
const digest = (token) => createHash('sha256').update(token).digest('hex');
const withTransaction = (db, work) => {
  db.exec('BEGIN IMMEDIATE');
  try { const result = work(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
};

function initDb(db) {
  db.exec(`PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      display_name TEXT NOT NULL, password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','user')), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      approval_status TEXT NOT NULL DEFAULT 'approved' CHECK(approval_status IN ('pending','approved','rejected'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seasons (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'registration',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY, season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id), team_name TEXT, status TEXT NOT NULL DEFAULT 'invited',
      UNIQUE(season_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE, UNIQUE(entry_id,name)
    );
    CREATE TABLE IF NOT EXISTS fixtures (
      id INTEGER PRIMARY KEY, season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      round INTEGER NOT NULL, leg INTEGER NOT NULL,
      home_entry_id INTEGER NOT NULL REFERENCES entries(id), away_entry_id INTEGER NOT NULL REFERENCES entries(id),
      home_score INTEGER, away_score INTEGER,
      CHECK(home_entry_id != away_entry_id), CHECK((home_score IS NULL) = (away_score IS NULL))
    );
    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY, fixture_id INTEGER NOT NULL REFERENCES fixtures(id) ON DELETE CASCADE,
      team TEXT NOT NULL CHECK(team IN ('home','away')),
      player_id INTEGER REFERENCES players(id), assist_id INTEGER REFERENCES players(id)
    );
    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY, fixture_id INTEGER NOT NULL REFERENCES fixtures(id) ON DELETE CASCADE,
      team TEXT NOT NULL CHECK(team IN ('home','away')),
      player_id INTEGER NOT NULL REFERENCES players(id), type TEXT NOT NULL CHECK(type IN ('yellow','red'))
    );
    CREATE INDEX IF NOT EXISTS idx_entries_season ON entries(season_id);
    CREATE INDEX IF NOT EXISTS idx_fixtures_season_round ON fixtures(season_id,round);
    CREATE INDEX IF NOT EXISTS idx_sessions_expiration ON sessions(expires_at);
  `);
  if (!db.prepare('PRAGMA table_info(users)').all().some((column) => column.name === 'approval_status')) {
    withTransaction(db, () => {
      db.exec("ALTER TABLE users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved' CHECK(approval_status IN ('pending','approved','rejected'))");
      db.prepare("UPDATE users SET approval_status='pending',active=0 WHERE role='user'").run();
      db.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='user')").run();
    });
  }
  db.prepare("UPDATE users SET active=0 WHERE approval_status!='approved' AND active!=0").run();
  const admin = db.prepare('SELECT id FROM users WHERE username = ?').get('lzx');
  if (!admin) {
    const password = process.env.ADMIN_INITIAL_PASSWORD ?? randomBytes(24).toString('base64url');
    if (!password) throw new Error('ADMIN_INITIAL_PASSWORD cannot be empty');
    db.prepare("INSERT INTO users(username,display_name,password_hash,role) VALUES ('lzx','lzx',?,'admin')").run(passwordHash(password));
    if (!process.env.ADMIN_INITIAL_PASSWORD) console.log(`[FC27] Initial lzx admin password (shown once): ${password}`);
  }
}

function getSessionUser(db, req) {
  const cookie = req.headers.cookie ?? '';
  const token = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('fc27_session='))?.slice('fc27_session='.length);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const row = db.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1 AND u.approval_status='approved'").get(digest(token), now());
  return row ?? null;
}
function requireUser(user) { if (!user) fail(401, '请先登录'); return user; }
function requireAdmin(user) { requireUser(user); if (user.role !== 'admin') fail(403, '仅管理员可操作'); return user; }
function cookieHeader(token, clear = false) {
  return `fc27_session=${token}; Path=/; HttpOnly; SameSite=Lax; ${clear ? 'Max-Age=0' : `Max-Age=${SESSION_SECONDS}`}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}
function setSession(db, res, userId) {
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now());
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(digest(token), userId, now() + SESSION_SECONDS);
  res.setHeader('Set-Cookie', cookieHeader(token));
}
function clearSession(db, req, res) {
  const token = (req.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith('fc27_session='))?.slice('fc27_session='.length);
  if (token && /^[a-f0-9]{64}$/.test(token)) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token));
  res.setHeader('Set-Cookie', cookieHeader('', true));
}
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}
async function readJson(req) {
  if (!/^application\/json(?:\s*;|\s*$)/i.test(req.headers['content-type'] ?? '')) fail(415, '请求需使用 application/json');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_JSON_BYTES) fail(413, '请求体过大');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400, 'JSON 格式无效'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, '请求体必须为对象');
  return body;
}
function getSeason(db, id) {
  const row = db.prepare('SELECT * FROM seasons WHERE id=?').get(id);
  if (!row) fail(404, '赛季不存在');
  return row;
}
function getFixture(db, id) {
  const row = db.prepare('SELECT * FROM fixtures WHERE id=?').get(id);
  if (!row) fail(404, '比赛不存在');
  return row;
}
const fixturesFor = (db, seasonId) => db.prepare('SELECT * FROM fixtures WHERE season_id=? ORDER BY round,id').all(seasonId);
function cardTotalsAndPending(db, fixtures, entryId, beforeFixture = null) {
  const players = db.prepare('SELECT id FROM players WHERE entry_id=?').all(entryId);
  const totals = new Map(players.map(({ id }) => [id, { playerId: id, remaining: 0, yellows: 0, reds: 0 }]));
  for (const fixture of fixtures) {
    if (fixture.home_entry_id !== entryId && fixture.away_entry_id !== entryId) continue;
    if (beforeFixture && fixture.id === beforeFixture.id) break;
    if (fixture.home_score === null) continue;
    for (const total of totals.values()) total.remaining = 0;
    const byPlayer = new Map();
    for (const card of db.prepare('SELECT player_id,type FROM cards WHERE fixture_id=?').all(fixture.id)) {
      if (!totals.has(card.player_id)) continue;
      const count = byPlayer.get(card.player_id) ?? { yellows: 0, reds: 0 };
      count[card.type === 'yellow' ? 'yellows' : 'reds']++;
      byPlayer.set(card.player_id, count);
    }
    for (const [id, count] of byPlayer) {
      const total = totals.get(id);
      const oldYellow = total.yellows;
      total.yellows += count.yellows;
      total.reds += count.reds;
      if (count.reds || count.yellows >= 2 || Math.floor(total.yellows / 3) > Math.floor(oldYellow / 3)) total.remaining = 1;
    }
  }
  return totals;
}
function seasonDetail(db, season) {
  const entries = db.prepare('SELECT e.*,u.username,u.display_name FROM entries e JOIN users u ON u.id=e.user_id WHERE e.season_id=? ORDER BY e.id').all(season.id);
  const fixtures = fixturesFor(db, season.id);
  const playerById = new Map();
  const participants = entries.map((entry) => {
    const players = db.prepare('SELECT id,name FROM players WHERE entry_id=? ORDER BY id').all(entry.id);
    for (const player of players) playerById.set(player.id, { ...player, entryId: entry.id, teamName: entry.team_name });
    return { entryId: entry.id, userId: entry.user_id, username: entry.username, displayName: entry.display_name, teamName: entry.team_name, status: entry.status, players };
  });
  const stats = new Map(entries.map((entry) => [entry.id, { entryId: entry.id, teamName: entry.team_name, played: 0, win: 0, draw: 0, loss: 0, gf: 0, ga: 0, gd: 0, points: 0 }]));
  const scorers = new Map(); const assists = new Map();
  const fixtureViews = fixtures.map((fixture) => {
    const goals = db.prepare('SELECT id,team,player_id AS playerId,assist_id AS assistId FROM goals WHERE fixture_id=? ORDER BY id').all(fixture.id);
    const cards = db.prepare('SELECT id,team,player_id AS playerId,type FROM cards WHERE fixture_id=? ORDER BY id').all(fixture.id);
    if (fixture.home_score !== null) {
      const home = stats.get(fixture.home_entry_id), away = stats.get(fixture.away_entry_id);
      for (const [team, scored, conceded] of [[home, fixture.home_score, fixture.away_score], [away, fixture.away_score, fixture.home_score]]) {
        team.played++; team.gf += scored; team.ga += conceded; team.gd += scored - conceded;
        if (scored > conceded) { team.win++; team.points += 3; }
        else if (scored === conceded) { team.draw++; team.points++; }
        else team.loss++;
      }
      for (const goal of goals) {
        if (goal.playerId !== null) scorers.set(goal.playerId, (scorers.get(goal.playerId) ?? 0) + 1);
        if (goal.assistId !== null) assists.set(goal.assistId, (assists.get(goal.assistId) ?? 0) + 1);
      }
    }
    return { id: fixture.id, round: fixture.round, leg: fixture.leg, homeEntryId: fixture.home_entry_id, awayEntryId: fixture.away_entry_id, homeScore: fixture.home_score, awayScore: fixture.away_score, goals, cards };
  });
  const rankings = (map, label) => [...map].map(([id, count]) => ({ playerId: id, playerName: playerById.get(id).name, teamName: playerById.get(id).teamName, [label]: count })).sort((a,b) => b[label] - a[label] || a.playerName.localeCompare(b.playerName, 'zh') || a.playerId - b.playerId);
  const suspensions = entries.flatMap((entry) => [...cardTotalsAndPending(db, fixtures, entry.id).values()]).filter((v) => v.remaining || v.yellows || v.reds).sort((a,b) => a.playerId - b.playerId);
  const cards = suspensions.filter((v) => v.yellows || v.reds).map((v) => ({ playerId: v.playerId, playerName: playerById.get(v.playerId).name, teamName: playerById.get(v.playerId).teamName, yellows: v.yellows, reds: v.reds })).sort((a,b) => b.reds - a.reds || b.yellows - a.yellows || a.playerId - b.playerId);
  return {
    season: { id: season.id, name: season.name, status: season.status }, participants, fixtures: fixtureViews,
    standings: [...stats.values()].sort((a,b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || (a.teamName ?? '').localeCompare(b.teamName ?? '', 'zh')),
    leaders: { scorers: rankings(scorers, 'goals'), assists: rankings(assists, 'assists'), cards }, suspensions,
  };
}
function recordResult(db, fixture, body) {
  const homeScore = integer(body.homeScore, '主队比分');
  const awayScore = integer(body.awayScore, '客队比分');
  if (!Array.isArray(body.goals) || body.goals.length !== homeScore + awayScore || !Array.isArray(body.cards) || body.cards.length > 200) fail(400, '进球数须与比分一致，牌事件须为数组');
  const fixtures = fixturesFor(db, fixture.season_id);
  const relevant = fixtures.filter((f) => [fixture.home_entry_id, fixture.away_entry_id].includes(f.home_entry_id) || [fixture.home_entry_id, fixture.away_entry_id].includes(f.away_entry_id));
  for (const candidate of relevant) {
    if (candidate.round < fixture.round && candidate.home_score === null) fail(409, '请先录入本队之前的比赛');
    if (candidate.round > fixture.round && candidate.home_score !== null) fail(409, '已有后续比赛结果，不能修改本场');
  }
  const players = new Map();
  for (const entryId of [fixture.home_entry_id, fixture.away_entry_id]) {
    for (const player of db.prepare('SELECT id FROM players WHERE entry_id=?').all(entryId)) players.set(player.id, entryId);
  }
  const suspended = new Set([fixture.home_entry_id, fixture.away_entry_id].flatMap((entryId) => [...cardTotalsAndPending(db, fixtures, entryId, fixture).values()].filter((v) => v.remaining).map((v) => v.playerId)));
  const entryFor = (team) => {
    if (team !== 'home' && team !== 'away') fail(400, '球队必须是 home 或 away');
    return team === 'home' ? fixture.home_entry_id : fixture.away_entry_id;
  };
  const checkPlayer = (id, entryId) => {
    assertId(id, '球员 ID');
    if (players.get(id) !== entryId) fail(400, '球员不属于该队');
    if (suspended.has(id)) fail(409, '停赛球员不能参加本场事件');
  };
  const scoreCount = { home: 0, away: 0 };
  const goals = body.goals.map((goal) => {
    if (!goal || typeof goal !== 'object' || Array.isArray(goal)) fail(400, '进球事件无效');
    const entryId = entryFor(goal.team);
    scoreCount[goal.team]++;
    const playerId = goal.playerId ?? null, assistId = goal.assistId ?? null;
    if (playerId !== null) checkPlayer(playerId, entryId);
    if (assistId !== null) {
      checkPlayer(assistId, entryId);
      if (playerId === null || assistId === playerId) fail(400, '助攻需有同队且不同于射手的球员');
    }
    return { team: goal.team, playerId, assistId };
  });
  if (scoreCount.home !== homeScore || scoreCount.away !== awayScore) fail(400, '主客队进球事件数与比分不符');
  const cards = body.cards.map((card) => {
    if (!card || typeof card !== 'object' || Array.isArray(card)) fail(400, '牌事件无效');
    const entryId = entryFor(card.team);
    checkPlayer(card.playerId, entryId);
    if (card.type !== 'yellow' && card.type !== 'red') fail(400, '牌类型无效');
    return { team: card.team, playerId: card.playerId, type: card.type };
  });
  withTransaction(db, () => {
    db.prepare('DELETE FROM goals WHERE fixture_id=?').run(fixture.id);
    db.prepare('DELETE FROM cards WHERE fixture_id=?').run(fixture.id);
    db.prepare('UPDATE fixtures SET home_score=?,away_score=? WHERE id=?').run(homeScore, awayScore, fixture.id);
    const goalInsert = db.prepare('INSERT INTO goals(fixture_id,team,player_id,assist_id) VALUES(?,?,?,?)');
    const cardInsert = db.prepare('INSERT INTO cards(fixture_id,team,player_id,type) VALUES(?,?,?,?)');
    for (const goal of goals) goalInsert.run(fixture.id, goal.team, goal.playerId, goal.assistId);
    for (const card of cards) cardInsert.run(fixture.id, card.team, card.playerId, card.type);
    const left = db.prepare('SELECT count(*) AS total FROM fixtures WHERE season_id=? AND home_score IS NULL').get(fixture.season_id).total;
    db.prepare('UPDATE seasons SET status=? WHERE id=?').run(left === 0 ? 'completed' : 'active', fixture.season_id);
  });
}

async function api(req, res, db, url) {
  const method = req.method, path = url.pathname;
  const user = getSessionUser(db, req);
  if (method === 'GET' && path === '/api/auth/me') return json(res, 200, { user: user ? publicUser(user) : null });
  if (method === 'POST' && path === '/api/auth/register') {
    const body = await readJson(req);
    const username = text(body.username, '用户名', 24);
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) fail(400, '用户名只能包含 3-24 位英文字母、数字或下划线');
    if (username.toLowerCase() === 'lzx') fail(409, '该用户名不可注册');
    const password = validatePassword(body.password), displayName = text(body.displayName, '昵称', 40);
    if (db.prepare('SELECT id FROM users WHERE username=?').get(username)) fail(409, '用户名已存在');
    db.prepare("INSERT INTO users(username,display_name,password_hash,role,active,approval_status) VALUES(?,?,?,'user',0,'pending')").run(username, displayName, passwordHash(password));
    return json(res, 201, { status: 'pending', message: '申请已提交，请等待管理员审核后登录' });
  }
  if (method === 'POST' && path === '/api/auth/login') {
    const body = await readJson(req);
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (username.length > 100 || password.length > 128) fail(401, '用户名或密码错误');
    const found = db.prepare('SELECT * FROM users WHERE username=?').get(username);
    if (!found || !checkPassword(password, found.password_hash)) fail(401, '用户名或密码错误');
    if (found.approval_status === 'pending') fail(403, '账号正在等待管理员审核');
    if (found.approval_status === 'rejected') fail(403, '账号申请未获通过，请联系管理员');
    if (!found.active) fail(403, '账号已停用');
    clearSession(db, req, res);
    setSession(db, res, found.id);
    return json(res, 200, { user: publicUser(found) });
  }
  requireUser(user);
  if (method === 'POST' && path === '/api/auth/logout') {
    clearSession(db, req, res);
    return json(res, 200, { ok: true });
  }
  if (method === 'PUT' && path === '/api/auth/password') {
    requireUser(user);
    const body = await readJson(req);
    if (typeof body.currentPassword !== 'string' || !checkPassword(body.currentPassword, user.password_hash)) fail(403, '当前密码不正确');
    const next = validatePassword(body.newPassword);
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(passwordHash(next), user.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    clearSession(db, req, res);
    return json(res, 200, { ok: true });
  }
  if (method === 'PUT' && path === '/api/profile') {
    requireUser(user);
    const { displayName } = await readJson(req);
    db.prepare('UPDATE users SET display_name=? WHERE id=?').run(text(displayName, '昵称', 40), user.id);
    return json(res, 200, { user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)) });
  }
  if (method === 'GET' && path === '/api/users') {
    requireAdmin(user);
    return json(res, 200, { users: db.prepare('SELECT id,username,display_name AS displayName,role,active,approval_status AS approvalStatus FROM users ORDER BY id').all().map((v) => ({ ...v, active: !!v.active })) });
  }
  let match = /^\/api\/users\/(\d+)\/approval$/.exec(path);
  if (match && method === 'PUT') {
    requireAdmin(user);
    const id = assertId(Number(match[1]));
    const { decision } = await readJson(req);
    if (decision !== 'approved' && decision !== 'rejected') fail(400, '审核结果无效');
    const target = db.prepare('SELECT role,approval_status FROM users WHERE id=?').get(id);
    if (!target) fail(404, '用户不存在');
    if (target.role === 'admin') fail(403, '不可审核管理员账号');
    if (target.approval_status === 'approved') fail(409, '该账号已通过审核');
    db.prepare('UPDATE users SET approval_status=?,active=? WHERE id=?').run(decision, decision === 'approved' ? 1 : 0, id);
    if (decision === 'rejected') db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    return json(res, 200, { ok: true });
  }
  match = /^\/api\/users\/(\d+)\/status$/.exec(path);
  if (match && method === 'PUT') {
    requireAdmin(user);
    const id = assertId(Number(match[1])); const body = await readJson(req);
    if (typeof body.active !== 'boolean') fail(400, 'active 必须为布尔值');
    const target = db.prepare('SELECT * FROM users WHERE id=?').get(id);
    if (!target) fail(404, '用户不存在');
    if (target.approval_status !== 'approved') fail(409, '请先审核账号，再管理启停状态');
    if (!body.active && (id === user.id || target.username.toLowerCase() === 'lzx')) fail(403, '不能停用当前管理员或 lzx');
    db.prepare('UPDATE users SET active=? WHERE id=?').run(Number(body.active), id);
    if (!body.active) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
    return json(res, 200, { ok: true });
  }
  if (method === 'GET' && path === '/api/seasons') {
    const seasons = db.prepare(`SELECT s.id,s.name,s.status,s.created_at AS createdAt,
      (SELECT count(*) FROM entries e WHERE e.season_id=s.id) AS participantCount,
      (SELECT count(*) FROM entries e WHERE e.season_id=s.id AND e.status='registered') AS registeredCount,
      (SELECT count(*) FROM fixtures f WHERE f.season_id=s.id AND f.home_score IS NOT NULL) AS completedCount,
      (SELECT count(*) FROM fixtures f WHERE f.season_id=s.id) AS matchCount
      FROM seasons s ORDER BY s.id DESC`).all();
    return json(res, 200, { seasons });
  }
  if (method === 'POST' && path === '/api/seasons') {
    requireAdmin(user);
    const body = await readJson(req);
    const name = text(body.name, '赛季名称', 80);
    const ids = uniqueIds(body.userIds, 2);
    const getUser = db.prepare('SELECT active,approval_status FROM users WHERE id=?');
    for (const id of ids) {
      const participant = getUser.get(id);
      if (!participant?.active || participant.approval_status !== 'approved') fail(400, '参赛者须为已审核通过的活跃账号');
    }
    const seasonId = withTransaction(db, () => {
      const result = db.prepare('INSERT INTO seasons(name) VALUES(?)').run(name);
      const insert = db.prepare('INSERT INTO entries(season_id,user_id) VALUES(?,?)');
      for (const id of ids) insert.run(result.lastInsertRowid, id);
      return Number(result.lastInsertRowid);
    });
    return json(res, 201, { season: { id: seasonId, name, status: 'registration' } });
  }
  match = /^\/api\/seasons\/(\d+)(?:\/(register|invite|schedule))?$/.exec(path);
  if (match) {
    const id = assertId(Number(match[1])); const action = match[2];
    const season = getSeason(db, id);
    if (method === 'GET' && !action) return json(res, 200, seasonDetail(db, season));
    if (method === 'POST' && action === 'register') {
      requireUser(user);
      const entry = db.prepare('SELECT * FROM entries WHERE season_id=? AND user_id=?').get(id, user.id);
      if (!entry) fail(403, '未获本赛季参赛邀请');
      const body = await readJson(req);
      if (getSeason(db, id).status !== 'registration') fail(409, '赛程已生成，不可修改报名');
      const teamName = text(body.teamName, '队伍名称', 50);
      if (!Array.isArray(body.players) || body.players.length < 1 || body.players.length > 40) fail(400, '球员名单须为 1-40 人');
      const players = body.players.map((name) => text(name, '球员姓名', 40));
      if (new Set(players.map((name) => name.toLocaleLowerCase())).size !== players.length) fail(400, '同队球员姓名不可重复');
      withTransaction(db, () => {
        db.prepare('DELETE FROM players WHERE entry_id=?').run(entry.id);
        db.prepare("UPDATE entries SET team_name=?,status='registered' WHERE id=?").run(teamName, entry.id);
        const insert = db.prepare('INSERT INTO players(entry_id,name) VALUES(?,?)');
        for (const name of players) insert.run(entry.id, name);
      });
      return json(res, 200, { entryId: entry.id, teamName, status: 'registered' });
    }
    if (method === 'POST' && action === 'invite') {
      requireAdmin(user);
      const ids = uniqueIds((await readJson(req)).userIds);
      if (getSeason(db, id).status !== 'registration') fail(409, '赛程已生成，不可邀请');
      const lookup = db.prepare('SELECT active,approval_status FROM users WHERE id=?');
      const exists = db.prepare('SELECT id FROM entries WHERE season_id=? AND user_id=?');
      for (const targetId of ids) {
        const target = lookup.get(targetId);
        if (!target?.active || target.approval_status !== 'approved') fail(400, '参赛者须为已审核通过的活跃账号');
        if (exists.get(id, targetId)) fail(409, '用户已获邀请');
      }
      withTransaction(db, () => {
        const insert = db.prepare('INSERT INTO entries(season_id,user_id) VALUES(?,?)');
        for (const targetId of ids) insert.run(id, targetId);
      });
      return json(res, 200, { ok: true });
    }
    if (method === 'POST' && action === 'schedule') {
      requireAdmin(user);
      if (season.status !== 'registration') fail(409, '赛程已生成');
      const entries = db.prepare('SELECT id,status FROM entries WHERE season_id=?').all(id);
      if (entries.length < 2 || entries.some((entry) => entry.status !== 'registered')) fail(409, '至少两队且全部完成报名后才能生成赛程');
      const draw = generateSchedule(entries.map((entry) => entry.id));
      withTransaction(db, () => {
        const insert = db.prepare('INSERT INTO fixtures(season_id,round,leg,home_entry_id,away_entry_id) VALUES(?,?,?,?,?)');
        for (const fixture of draw) insert.run(id, fixture.round, fixture.leg, fixture.homeEntryId, fixture.awayEntryId);
        db.prepare("UPDATE seasons SET status='active' WHERE id=?").run(id);
      });
      return json(res, 200, { fixtures: fixturesFor(db, id).map((f) => ({ id: f.id, round: f.round, leg: f.leg, homeEntryId: f.home_entry_id, awayEntryId: f.away_entry_id, homeScore: null, awayScore: null, goals: [], cards: [] })) });
    }
  }
  match = /^\/api\/fixtures\/(\d+)\/result$/.exec(path);
  if (match && method === 'PUT') {
    requireAdmin(user);
    const fixture = getFixture(db, assertId(Number(match[1])));
    recordResult(db, fixture, await readJson(req));
    return json(res, 200, { ok: true });
  }
  fail(404, '接口不存在');
}
function serveStatic(req, res, url, staticDir) {
  if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, '方法不允许');
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { fail(400, '路径编码无效'); }
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').includes('..')) fail(400, '路径无效');
  const path = resolve(staticDir, `.${pathname}`);
  if (path !== staticDir && !path.startsWith(staticDir + sep)) fail(403, '路径无效');
  let file = path;
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (pathname.includes('.') || !existsSync(join(staticDir, 'index.html'))) fail(404, '页面不存在');
    file = join(staticDir, 'index.html');
  }
  // Prevent symlink escapes: only serve files from the dedicated build directory.
  const root = realpathSync(staticDir), actual = realpathSync(file);
  if (actual !== root && !actual.startsWith(root + sep)) fail(403, '路径无效');
  const data = readFileSync(file);
  res.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Length': data.length });
  res.end(req.method === 'HEAD' ? undefined : data);
}

/** Start the HTTP server; callers can close both server and db after tests. */
export async function startServer({ host = process.env.HOST ?? '127.0.0.1', port = Number(process.env.PORT ?? 3001), dbPath = process.env.DB_PATH ?? join(ROOT, 'data', 'league.sqlite'), staticDir = join(ROOT, 'dist') } = {}) {
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be an integer between 0 and 65535');
  const location = resolve(dbPath);
  mkdirSync(dirname(location), { recursive: true });
  const db = new DatabaseSync(location);
  db.exec('PRAGMA busy_timeout=5000');
  try { initDb(db); } catch (error) { db.close(); throw error; }
  const staticRoot = resolve(staticDir);
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await api(req, res, db, url);
      else serveStatic(req, res, url, staticRoot);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      if (!(error instanceof HttpError)) console.error('[FC27] Request error:', error);
      json(res, error instanceof HttpError ? error.status : 500, { error: error instanceof HttpError ? error.message : '服务器内部错误' });
    }
  });
  try {
    await new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen);
      server.listen(port, host, () => { server.removeListener('error', rejectListen); resolveListen(); });
    });
  } catch (error) { db.close(); throw error; }
  return { server, db, address: server.address(), close: async () => {
    await new Promise((resolveClose, rejectClose) => server.close((error) => error ? rejectClose(error) : resolveClose()));
    db.close();
  } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().then(({ address }) => console.log(`[FC27] Listening at http://${address.address}:${address.port}`)).catch((error) => {
    console.error('[FC27] Failed to start:', error);
    process.exitCode = 1;
  });
}
