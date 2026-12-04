import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { generateSchedule } from '../lib/schedule.mjs';
import { startServer } from '../server.mjs';

test('随机双循环：每组主客各一场、奇数队每轮轮空', () => {
  for (const size of [2, 3, 4, 5, 6, 7]) {
    const fixtures = generateSchedule(Array.from({ length: size }, (_, i) => i + 1));
    assert.equal(fixtures.length, size * (size - 1));
    const perPair = new Map();
    for (const fixture of fixtures) {
      const key = `${fixture.homeEntryId}:${fixture.awayEntryId}`;
      perPair.set(key, (perPair.get(key) ?? 0) + 1);
    }
    for (let a = 1; a <= size; a++) {
      for (let b = 1; b <= size; b++) {
        if (a !== b) assert.equal(perPair.get(`${a}:${b}`), 1);
      }
    }
    for (let round = 1; round <= (size % 2 ? size : size - 1) * 2; round++) {
      const teams = fixtures.filter((f) => f.round === round).flatMap((f) => [f.homeEntryId, f.awayEntryId]);
      assert.equal(new Set(teams).size, teams.length);
      assert.equal(teams.length, size - size % 2);
    }
  }
});

test('缺少 DATABASE_URL 时直接报错，不尝试 SQLite', async () => {
  await assert.rejects(startServer({ databaseUrl: '', port: 0 }), /DATABASE_URL/);
});

test('认证、权限、报名、统计、停赛和持久化（PostgreSQL 集成）', { skip: !process.env.TEST_DATABASE_URL && '设置 TEST_DATABASE_URL 后运行' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc27-test-'));
  const schema = `fc27_test_${randomBytes(10).toString('hex')}`;
  const dbAdmin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const testUrl = new URL(process.env.TEST_DATABASE_URL);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const databaseUrl = testUrl.toString();
  const staticDir = join(dir, 'dist');
  mkdirSync(staticDir);
  writeFileSync(join(staticDir, 'index.html'), '<h1>FC27 league</h1>');
  const oldPassword = process.env.ADMIN_INITIAL_PASSWORD;
  process.env.ADMIN_INITIAL_PASSWORD = 'AdminInitialPass!123';
  let app;
  const cookies = new Map();
  async function request(method, path, data, account, expected = 200) {
    const headers = {};
    if (data !== undefined) headers['content-type'] = 'application/json';
    if (account === undefined && method === 'GET' && path.startsWith('/api/seasons')) account = 'admin';
    if (account && cookies.has(account)) headers.cookie = cookies.get(account);
    const response = await fetch(`http://127.0.0.1:${app.address.port}${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
    const value = await response.json();
    assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(value)}`);
    if (account && response.headers.get('set-cookie')) cookies.set(account, response.headers.get('set-cookie').split(';')[0]);
    return value;
  }
  try {
    await dbAdmin.query(`CREATE SCHEMA "${schema}"`);
    app = await startServer({ host: '127.0.0.1', port: 0, databaseUrl, staticDir });
    const staticResponse = await fetch(`http://127.0.0.1:${app.address.port}/`);
    assert.equal(staticResponse.status, 200);
    assert.match(await staticResponse.text(), /FC27 league/);
    assert.equal((await fetch(`http://127.0.0.1:${app.address.port}/%2e%2e/server.mjs`)).status, 404);
    assert.equal((await request('GET', '/api/auth/me')).user, null);
    const badType = await fetch(`http://127.0.0.1:${app.address.port}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
    assert.equal(badType.status, 415);
    assert.equal(typeof (await badType.json()).error, 'string');
    await request('POST', '/api/auth/register', { username: 'LzX', displayName: 'Bad', password: 'pass12345' }, null, 409);
    await request('POST', '/api/auth/login', { username: 'lzx', password: 'AdminInitialPass!123' }, 'admin');
    const adminUser = (await request('GET', '/api/auth/me', undefined, 'admin')).user;
    assert.equal(adminUser.role, 'admin');
    await app.db.query("UPDATE users SET approval_status='pending' WHERE id=$1", [adminUser.id]);
    assert.equal((await request('GET', '/api/auth/me', undefined, 'admin')).user, null);
    await request('GET', '/api/seasons', undefined, 'admin', 401);
    await request('POST', '/api/auth/login', { username: 'lzx', password: 'AdminInitialPass!123' }, 'admin', 403);
    await app.db.query("UPDATE users SET approval_status='approved' WHERE id=$1", [adminUser.id]);
    assert.equal((await request('GET', '/api/auth/me', undefined, 'admin')).user.id, adminUser.id);
    await request('GET', '/api/seasons', undefined, null, 401);
    await request('GET', '/api/seasons/1', undefined, null, 401);
    for (const [username, displayName, password] of [['alice', 'Alice', 'passwordA1'], ['bob', 'Bob', 'passwordB1'], ['charlie', 'C', 'passwordC1']]) {
      const result = await request('POST', '/api/auth/register', { username, displayName, password }, undefined, 201);
      assert.equal(result.status, 'pending');
    }
    await request('POST', '/api/auth/login', { username: 'alice', password: 'passwordA1' }, 'alice', 403);
    await request('GET', '/api/seasons', undefined, 'alice', 401);
    assert.equal((await request('GET', '/api/auth/me', undefined, 'alice')).user, null);
    const pendingUsers = (await request('GET', '/api/users', undefined, 'admin')).users;
    const alice = pendingUsers.find((u) => u.username === 'alice');
    const bob = pendingUsers.find((u) => u.username === 'bob');
    const charlie = pendingUsers.find((u) => u.username === 'charlie');
    assert.equal(alice.approvalStatus, 'pending');
    assert.equal(alice.active, false);
    // Regression: a legacy/misconfigured active flag must not bypass pending approval.
    await app.db.query('UPDATE users SET active=true WHERE id=$1', [alice.id]);
    await request('POST', '/api/auth/login', { username: 'alice', password: 'passwordA1' }, 'alice', 403);
    await app.db.query('UPDATE users SET active=false WHERE id=$1', [alice.id]);
    await request('PUT', `/api/users/${alice.id}/approval`, { decision: 'approved' }, 'alice', 401);
    await request('PUT', `/api/users/${alice.id}/status`, { active: true }, 'admin', 409);
    await request('POST', '/api/seasons', { name: 'Pending cannot play', userIds: [adminUser.id, alice.id] }, 'admin', 400);
    for (const account of [alice, bob, charlie]) await request('PUT', `/api/users/${account.id}/approval`, { decision: 'approved' }, 'admin');
    assert.equal((await request('GET', '/api/users', undefined, 'admin')).users.find((u) => u.id === alice.id).active, true);
    await request('PUT', `/api/users/${alice.id}/approval`, { decision: 'approved' }, 'admin', 409);
    for (const [username, password] of [['alice', 'passwordA1'], ['bob', 'passwordB1'], ['charlie', 'passwordC1']]) {
      await request('POST', '/api/auth/login', { username, password }, username);
    }
    await request('GET', '/api/users', undefined, 'alice', 403);
    await request('PUT', `/api/users/${alice.id}/status`, { active: false }, 'alice', 403);
    await request('PUT', '/api/users/1/status', { active: false }, 'admin', 403);
    await request('POST', '/api/seasons', { name: 'Season A', userIds: [alice.id, alice.id] }, 'admin', 400);
    await request('POST', '/api/seasons', { name: 'Season A', userIds: [alice.id] }, 'admin', 400);
    const season = (await request('POST', '/api/seasons', { name: 'Season A', userIds: [alice.id, bob.id] }, 'admin', 201)).season;
    await request('POST', `/api/seasons/${season.id}/schedule`, {}, 'admin', 409);
    await request('POST', `/api/seasons/${season.id}/register`, { teamName: 'Other', players: ['Nobody'] }, 'charlie', 403);
    await request('POST', `/api/seasons/${season.id}/invite`, { userIds: [charlie.id] }, 'alice', 403);
    await request('POST', `/api/seasons/${season.id}/register`, { teamName: 'A', players: ['Alex', 'alex'] }, 'alice', 400);
    await request('POST', `/api/seasons/${season.id}/register`, { teamName: 'A', players: ['Alex', 'Alice'] }, 'alice');
    await request('POST', `/api/seasons/${season.id}/register`, { teamName: 'A2', players: ['Alex', 'Alice'] }, 'alice');
    await request('POST', `/api/seasons/${season.id}/register`, { teamName: 'B', players: ['Alex', 'Bob'] }, 'bob');
    await request('POST', `/api/seasons/${season.id}/schedule`, {}, 'alice', 403);
    let detail = await request('GET', `/api/seasons/${season.id}`);
    const a = detail.participants.find((v) => v.userId === alice.id);
    const b = detail.participants.find((v) => v.userId === bob.id);
    assert.equal(detail.participants.length, 2);
    assert.equal(a.teamName, 'A2');
    assert.notEqual(a.players[0].id, b.players[0].id);
    const scheduleUrl = `http://127.0.0.1:${app.address.port}/api/seasons/${season.id}/schedule`;
    const concurrentSchedules = await Promise.all([1, 2].map(() => fetch(scheduleUrl, {
      method: 'POST', headers: { cookie: cookies.get('admin') },
    })));
    assert.deepEqual(concurrentSchedules.map((response) => response.status).sort(), [200, 409]);
    detail = await request('GET', `/api/seasons/${season.id}`);
    assert.equal(detail.fixtures.length, 2);
    assert.equal(detail.fixtures[0].round, 1);
    assert.equal(detail.fixtures[1].round, 2);
    await request('POST', `/api/seasons/${season.id}/register`, { teamName: 'New', players: ['Alex'] }, 'alice', 409);
    await request('POST', `/api/seasons/${season.id}/invite`, { userIds: [charlie.id] }, 'admin', 409);
    const [first, second] = detail.fixtures;
    const home = detail.participants.find((v) => v.entryId === first.homeEntryId);
    const away = detail.participants.find((v) => v.entryId === first.awayEntryId);
    const goal = { team: 'home', playerId: home.players[0].id, assistId: home.players[1].id };
    await request('PUT', `/api/fixtures/${first.id}/result`, { homeScore: 1, awayScore: 0, goals: [{ ...goal, assistId: away.players[0].id }], cards: [] }, 'admin', 400);
    await request('PUT', `/api/fixtures/${first.id}/result`, { homeScore: 1, awayScore: 0, goals: [{ ...goal, playerId: null }], cards: [] }, 'admin', 400);
    await request('PUT', `/api/fixtures/${second.id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: [] }, 'admin', 409);
    await request('PUT', `/api/fixtures/${first.id}/result`, { homeScore: 1, awayScore: 0, goals: [goal], cards: [{ team: 'home', playerId: home.players[0].id, type: 'red' }] }, 'alice', 403);
    await request('PUT', `/api/fixtures/${first.id}/result`, { homeScore: 1, awayScore: 0, goals: [goal], cards: [{ team: 'home', playerId: home.players[0].id, type: 'red' }] }, 'admin');
    detail = await request('GET', `/api/seasons/${season.id}`);
    assert.deepEqual(detail.leaders.scorers.map((s) => s.playerId), [home.players[0].id]);
    assert.deepEqual(detail.leaders.assists.map((s) => s.playerId), [home.players[1].id]);
    assert.equal(detail.suspensions.find((s) => s.playerId === home.players[0].id).remaining, 1);
    assert.equal(detail.standings[0].points, 3);
    assert.equal(detail.leaders.cards[0].reds, 1);
    // A rejected replacement must leave the previous score and events intact.
    await request('PUT', `/api/fixtures/${first.id}/result`, {
      homeScore: 0, awayScore: 0, goals: [], cards: [{ team: 'away', playerId: home.players[0].id, type: 'yellow' }],
    }, 'admin', 400);
    const unchanged = await request('GET', `/api/seasons/${season.id}`);
    assert.equal(unchanged.fixtures[0].homeScore, 1);
    assert.equal(unchanged.fixtures[0].goals.length, 1);
    assert.equal(unchanged.fixtures[0].cards.length, 1);
    const secondTeam = second.homeEntryId === home.entryId ? 'home' : 'away';
    const otherTeam = secondTeam === 'home' ? 'away' : 'home';
    await request('PUT', `/api/fixtures/${second.id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: [{ team: secondTeam, playerId: home.players[0].id, type: 'yellow' }] }, 'admin', 409);
    await request('PUT', `/api/fixtures/${second.id}/result`, { homeScore: secondTeam === 'home' ? 1 : 0, awayScore: secondTeam === 'away' ? 1 : 0, goals: [{ team: secondTeam, playerId: home.players[0].id, assistId: null }], cards: [] }, 'admin', 409);
    await request('PUT', `/api/fixtures/${second.id}/result`, { homeScore: otherTeam === 'home' ? 1 : 0, awayScore: otherTeam === 'away' ? 1 : 0, goals: [{ team: otherTeam, playerId: away.players[0].id, assistId: null }], cards: [] }, 'admin');
    await request('PUT', `/api/fixtures/${first.id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: [] }, 'admin', 409);
    detail = await request('GET', `/api/seasons/${season.id}`);
    assert.equal(detail.season.status, 'completed');
    assert.equal(detail.standings.find((s) => s.entryId === home.entryId).played, 2);
    assert.equal(detail.suspensions.find((s) => s.playerId === home.players[0].id).remaining, 0);
    assert.equal(detail.leaders.scorers.length, 2);
    const list = await request('GET', '/api/seasons');
    assert.equal(list.seasons[0].completedCount, 2);
    assert.equal(list.seasons[0].matchCount, 2);

    const yellowSeason = (await request('POST', '/api/seasons', { name: 'Cards', userIds: [alice.id, bob.id] }, 'admin', 201)).season;
    await request('POST', `/api/seasons/${yellowSeason.id}/register`, { teamName: 'A', players: ['Alex'] }, 'alice');
    await request('POST', `/api/seasons/${yellowSeason.id}/register`, { teamName: 'B', players: ['Alex'] }, 'bob');
    await request('POST', `/api/seasons/${yellowSeason.id}/schedule`, {}, 'admin');
    const ys = await request('GET', `/api/seasons/${yellowSeason.id}`);
    const af = ys.participants.find((p) => p.userId === alice.id);
    const team = ys.fixtures[0].homeEntryId === af.entryId ? 'home' : 'away';
    await request('PUT', `/api/fixtures/${ys.fixtures[0].id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: [{ team, playerId: af.players[0].id, type: 'yellow' }, { team, playerId: af.players[0].id, type: 'yellow' }] }, 'admin');
    const pending = await request('GET', `/api/seasons/${yellowSeason.id}`);
    assert.equal(pending.suspensions.find((s) => s.playerId === af.players[0].id).remaining, 1);
    await request('PUT', `/api/fixtures/${ys.fixtures[1].id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: [] }, 'admin');
    assert.equal((await request('GET', `/api/seasons/${yellowSeason.id}`)).suspensions.find((s) => s.playerId === af.players[0].id).remaining, 0);

    await request('POST', '/api/auth/register', { username: 'dave', displayName: 'Dave', password: 'passwordD1' }, undefined, 201);
    const dave = (await request('GET', '/api/users', undefined, 'admin')).users.find((u) => u.username === 'dave');
    await request('PUT', `/api/users/${dave.id}/approval`, { decision: 'rejected' }, 'admin');
    await request('POST', '/api/auth/login', { username: 'dave', password: 'passwordD1' }, 'dave', 403);
    await request('PUT', `/api/users/${dave.id}/approval`, { decision: 'approved' }, 'admin');
    await request('POST', '/api/auth/login', { username: 'dave', password: 'passwordD1' }, 'dave');
    const league = (await request('POST', '/api/seasons', { name: 'Three yellows', userIds: [alice.id, bob.id, charlie.id, dave.id] }, 'admin', 201)).season;
    for (const [id, account] of [[alice.id, 'alice'], [bob.id, 'bob'], [charlie.id, 'charlie'], [dave.id, 'dave']]) {
      await request('POST', `/api/seasons/${league.id}/register`, { teamName: account, players: ['Alex'] }, account);
    }
    await request('POST', `/api/seasons/${league.id}/schedule`, {}, 'admin');
    const four = await request('GET', `/api/seasons/${league.id}`);
    const aliceEntry = four.participants.find((p) => p.userId === alice.id);
    for (const match of four.fixtures.filter((f) => f.round <= 3)) {
      const aliceTeam = match.homeEntryId === aliceEntry.entryId ? 'home' : match.awayEntryId === aliceEntry.entryId ? 'away' : null;
      await request('PUT', `/api/fixtures/${match.id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: aliceTeam ? [{ team: aliceTeam, playerId: aliceEntry.players[0].id, type: 'yellow' }] : [] }, 'admin');
    }
    assert.equal((await request('GET', `/api/seasons/${league.id}`)).suspensions.find((s) => s.playerId === aliceEntry.players[0].id).remaining, 1);
    const fourth = four.fixtures.find((f) => f.round === 4 && (f.homeEntryId === aliceEntry.entryId || f.awayEntryId === aliceEntry.entryId));
    const fourthTeam = fourth.homeEntryId === aliceEntry.entryId ? 'home' : 'away';
    await request('PUT', `/api/fixtures/${fourth.id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: [{ team: fourthTeam, playerId: aliceEntry.players[0].id, type: 'yellow' }] }, 'admin', 409);
    await request('PUT', `/api/fixtures/${fourth.id}/result`, { homeScore: 0, awayScore: 0, goals: [], cards: [] }, 'admin');
    assert.equal((await request('GET', `/api/seasons/${league.id}`)).suspensions.find((s) => s.playerId === aliceEntry.players[0].id).remaining, 0);

    const adminSeason = (await request('POST', '/api/seasons', { name: 'Admin plays', userIds: [adminUser.id, alice.id] }, 'admin', 201)).season;
    let adminDetail = await request('GET', `/api/seasons/${adminSeason.id}`);
    assert.equal(adminDetail.participants.find((p) => p.userId === adminUser.id).status, 'invited');
    await request('POST', `/api/seasons/${adminSeason.id}/register`, { teamName: 'lzx FC', players: ['Alex', 'Captain'] }, 'admin');
    await request('POST', `/api/seasons/${adminSeason.id}/register`, { teamName: 'Alice FC', players: ['Alex'] }, 'alice');
    await request('POST', `/api/seasons/${adminSeason.id}/schedule`, {}, 'admin');
    adminDetail = await request('GET', `/api/seasons/${adminSeason.id}`);
    const adminEntry = adminDetail.participants.find((p) => p.userId === adminUser.id);
    assert.equal(adminEntry.teamName, 'lzx FC');
    assert.equal(adminDetail.fixtures.length, 2);
    const adminMatch = adminDetail.fixtures[0];
    const adminTeam = adminMatch.homeEntryId === adminEntry.entryId ? 'home' : 'away';
    await request('PUT', `/api/fixtures/${adminMatch.id}/result`, {
      homeScore: adminTeam === 'home' ? 1 : 0, awayScore: adminTeam === 'away' ? 1 : 0,
      goals: [{ team: adminTeam, playerId: adminEntry.players[0].id, assistId: adminEntry.players[1].id }], cards: [],
    }, 'admin');
    adminDetail = await request('GET', `/api/seasons/${adminSeason.id}`);
    assert.equal(adminDetail.leaders.scorers[0].teamName, 'lzx FC');
    assert.equal(adminDetail.standings[0].entryId, adminEntry.entryId);
    assert.equal((await request('GET', '/api/auth/me', undefined, 'admin')).user.role, 'admin');

    const invitedSeason = (await request('POST', '/api/seasons', { name: 'Invite lzx', userIds: [bob.id, charlie.id] }, 'admin', 201)).season;
    await request('POST', `/api/seasons/${invitedSeason.id}/invite`, { userIds: [adminUser.id] }, 'admin');
    await request('POST', `/api/seasons/${invitedSeason.id}/invite`, { userIds: [adminUser.id] }, 'admin', 409);
    await request('POST', `/api/seasons/${invitedSeason.id}/register`, { teamName: 'lzx United', players: ['Captain'] }, 'admin');
    assert.equal((await request('GET', `/api/seasons/${invitedSeason.id}`)).participants.find((p) => p.userId === adminUser.id).teamName, 'lzx United');

    await request('PUT', `/api/users/${bob.id}/status`, { active: false }, 'admin');
    assert.equal((await request('GET', '/api/auth/me', undefined, 'bob')).user, null);
    await request('POST', '/api/auth/login', { username: 'bob', password: 'passwordB1' }, 'bob', 403);
    await request('PUT', `/api/users/${bob.id}/status`, { active: true }, 'admin');
    await request('PUT', '/api/profile', { displayName: 'Alice New' }, 'alice');
    await request('PUT', '/api/auth/password', { currentPassword: 'incorrect', newPassword: 'passwordA2' }, 'alice', 403);
    await request('PUT', '/api/auth/password', { currentPassword: 'passwordA1', newPassword: 'passwordA2' }, 'alice');
    assert.equal((await request('GET', '/api/auth/me', undefined, 'alice')).user, null);
    await request('POST', '/api/auth/login', { username: 'alice', password: 'passwordA2' }, 'alice');
    assert.equal((await request('GET', '/api/auth/me', undefined, 'alice')).user.displayName, 'Alice New');
    await request('POST', '/api/auth/logout', undefined, 'alice');
    assert.equal((await request('GET', '/api/auth/me', undefined, 'alice')).user, null);
    await app.close();
    app = await startServer({ host: '127.0.0.1', port: 0, databaseUrl, staticDir });
    assert.equal((await request('GET', '/api/seasons')).seasons.length, 5);
    assert.equal((await request('GET', `/api/seasons/${adminSeason.id}`)).standings[0].entryId, adminEntry.entryId);
    await request('POST', '/api/auth/login', { username: 'lzx', password: 'AdminInitialPass!123' }, 'admin');
    assert.equal((await request('GET', `/api/seasons/${season.id}`)).fixtures.length, 2);
  } finally {
    try {
      if (app) await app.close();
      await dbAdmin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await dbAdmin.end();
      if (oldPassword === undefined) delete process.env.ADMIN_INITIAL_PASSWORD;
      else process.env.ADMIN_INITIAL_PASSWORD = oldPassword;
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
