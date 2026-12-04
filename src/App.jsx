import { useCallback, useEffect, useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowRight, BarChart3, CalendarDays, Check,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardList, Crown, Flame,
  LayoutDashboard, LockKeyhole, LogOut, Medal, Menu, Plus, Settings2,
  Shield, ShieldCheck, Sparkles, Swords, Target, Trophy, UserRound, UsersRound, X,
} from 'lucide-react';

const API = async (url, options = {}) => {
  const response = await fetch(`/api${url}`, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`);
  return data;
};

const initials = name => [...(name ?? '')].slice(0, 3).join('').toUpperCase() || 'FC';
const teamBadge = entry => entry?.teamShortName || initials(entry?.teamName || entry?.displayName || entry?.username);
const completed = fixture => fixture.homeScore !== null && fixture.homeScore !== undefined;
const sortFixtures = fixtures => [...fixtures].sort((a, b) => a.round - b.round || a.id - b.id);
const orderLabel = (index) => String(index).padStart(2, '0');
const nav = [
  { id: 'dashboard', label: '总览', icon: LayoutDashboard },
  { id: 'seasons', label: '赛季管理', icon: Trophy },
  { id: 'fixtures', label: '赛程与赛果', icon: CalendarDays },
  { id: 'standings', label: '联赛积分榜', icon: BarChart3 },
  { id: 'rankings', label: '球员榜单', icon: Target },
  { id: 'teams', label: '参赛球队', icon: UsersRound },
];
const pages = {
  dashboard: ['赛事总览', '掌握每一轮的精彩时刻'],
  seasons: ['赛季管理', '从组队报名到开赛，一切井然有序'],
  fixtures: ['赛程与赛果', '每一次交锋，都值得被记录'],
  standings: ['联赛积分榜', '每一分，都向冠军更近一步'],
  rankings: ['球员榜单', '聚焦改变比赛的关键人物'],
  teams: ['参赛球队', '认识本赛季的所有挑战者'],
  admin: ['账号管理', '管理参赛成员与账号状态'],
  settings: ['账号设置', '管理你的个人资料与登录安全'],
};

function Pill({ children, tone = 'neutral' }) { return <span className={`pill pill-${tone}`}>{children}</span>; }
function Empty({ icon: Icon = Trophy, title, description, action }) {
  return <div className="empty"><span className="empty-icon"><Icon size={27} strokeWidth={1.65} /></span><h3>{title}</h3><p>{description}</p>{action}</div>;
}
function Modal({ title, subtitle, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-header"><div><span className="eyebrow">THE TOUCHLINE / ACTION</span><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" onClick={onClose} aria-label="关闭"><X size={20} /></button></div>
      {children}
    </div>
  </div>;
}
function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [working, setWorking] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(''); setWorking(true);
    try {
      const result = await API(`/auth/${mode === 'login' ? 'login' : 'register'}`, { method: 'POST', body: { username: username.trim(), password, displayName: displayName.trim() } });
      if (mode === 'register') {
        setMode('login');
        setPassword('');
        setSuccess(result.message || '申请已提交，等待管理员审核后即可登录。');
      } else onAuth(result.user);
    } catch (err) { setError(err.message); } finally { setWorking(false); }
  }
  return <div className="auth-page">
    <div className="auth-visual">
      <div className="auth-brand"><span className="brand-mark"><Activity size={23} strokeWidth={2.5} /></span><span>THE <strong>TOUCHLINE</strong><small>FC27 UT LEAGUE HUB</small></span></div>
      <div className="auth-orbit orbit-one" /><div className="auth-orbit orbit-two" /><div className="auth-orbit orbit-three" />
      <div className="auth-visual-content"><span className="hero-kicker"><span className="live-dot" /> YOUR LEAGUE. YOUR LEGACY.</span><h1>足球不止<br />于<span>九十分钟</span><i>.</i></h1><p>从组建球队到捧起奖杯，让每一场较量都有迹可循。你的 FC27 UT 联赛，从这里开始。</p><div className="hero-line" /><div className="hero-footer"><span>01 / 赛季</span><span>02 / 交锋</span><span>03 / 荣耀</span></div></div>
      <div className="auth-visual-bottom">BUILT FOR THE BEAUTIFUL GAME <span>↗</span></div>
    </div>
    <div className="auth-panel"><div className="auth-panel-top">FC27 UT <span>·</span> 联赛管理平台</div><div className="auth-form-wrap"><span className="form-kicker">WELCOME TO THE GAME</span><h2>{mode === 'login' ? '欢迎回来。' : '加入这场比赛。'}</h2><p className="auth-subtitle">{mode === 'login' ? '登录你的账号，继续未完的赛季。' : '提交注册申请，管理员审核通过后即可登录联赛。'}</p><div className="auth-tabs"><button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>登录账号</button><button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); setSuccess(''); }}>创建账号</button></div>
      <form onSubmit={submit} className="stack-form">
        <label>用户名<input required minLength={3} maxLength={30} autoComplete="username" placeholder="输入你的用户名" value={username} onChange={e => setUsername(e.target.value)} /></label>
        {mode === 'register' && <label>显示名称<input required maxLength={40} placeholder="你希望大家如何称呼你" value={displayName} onChange={e => setDisplayName(e.target.value)} /></label>}
        <label>密码<input required minLength={8} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="至少 8 位密码" value={password} onChange={e => setPassword(e.target.value)} /></label>
        {success && <div className="form-success" role="status"><ShieldCheck size={17} /> {success}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button button-primary button-full" disabled={working}>{working ? '请稍候...' : mode === 'login' ? '进入联赛中心' : '提交注册申请'} <ArrowRight size={17} /></button>
      </form><div className="auth-note"><ShieldCheck size={17} /> 你的比赛数据将被安全保存</div></div><div className="auth-panel-bottom">© 2026 THE TOUCHLINE <span>PLAY THE GAME. WRITE THE STORY.</span></div></div>
  </div>;
}

function SeasonForm({ users, onSubmit, onClose }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const eligible = users.filter(u => u.active && u.approvalStatus === 'approved');
  return <Modal title="开启新赛季" subtitle="选择参与的账号，邀请他们组建球队。" onClose={onClose}>
    <form className="modal-body stack-form" onSubmit={async event => { event.preventDefault(); setBusy(true); try { await onSubmit({ name: name.trim(), userIds: picked }); } finally { setBusy(false); } }}>
      <label>赛季名称<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="例如：FC27 秋季冠军联赛" /></label>
      <div><div className="field-title">选择参赛账号 <span>至少 2 人 · 已选 {picked.length} 人</span></div><div className="pick-list">{eligible.length ? eligible.map(u => <label className={`pick-row ${picked.includes(u.id) ? 'picked' : ''}`} key={u.id}><input type="checkbox" checked={picked.includes(u.id)} onChange={() => setPicked(picked.includes(u.id) ? picked.filter(id => id !== u.id) : [...picked, u.id])} /><span className="small-avatar">{initials(u.displayName || u.username)}</span><span className="pick-info"><strong>{u.displayName || u.username}</strong><small>@{u.username}</small></span><span className="pick-check"><Check size={14} /></span></label>) : <p className="hint">至少需要两名账号，请先让其他参赛者注册。</p>}</div></div>
      <div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>取消</button><button className="button button-primary" disabled={busy || picked.length < 2}>{busy ? '创建中...' : '创建赛季'} <ArrowRight size={16} /></button></div>
    </form>
  </Modal>;
}
function InviteForm({ users, participants, onSubmit, onClose }) {
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const existing = new Set(participants.map(p => p.userId));
  const eligible = users.filter(u => u.active && u.approvalStatus === 'approved' && !existing.has(u.id));
  return <Modal title="邀请更多球队" subtitle="新成员将在自己的账号中完成球队报名。" onClose={onClose}>
    <div className="modal-body"><div className="pick-list">{eligible.length ? eligible.map(u => <label className={`pick-row ${picked.includes(u.id) ? 'picked' : ''}`} key={u.id}><input type="checkbox" checked={picked.includes(u.id)} onChange={() => setPicked(picked.includes(u.id) ? picked.filter(id => id !== u.id) : [...picked, u.id])} /><span className="small-avatar">{initials(u.displayName || u.username)}</span><span className="pick-info"><strong>{u.displayName || u.username}</strong><small>@{u.username}</small></span><span className="pick-check"><Check size={14} /></span></label>) : <p className="hint">所有可用账号都已参与当前赛季。</p>}</div><div className="modal-actions"><button className="button button-ghost" onClick={onClose}>取消</button><button className="button button-primary" disabled={!picked.length || busy} onClick={async () => { setBusy(true); try { await onSubmit({ userIds: picked }); } finally { setBusy(false); } }}>发送邀请 <ArrowRight size={16} /></button></div></div>
  </Modal>;
}
function RegisterForm({ entry, onSubmit, onClose }) {
  const [teamName, setTeamName] = useState(entry?.teamName || '');
  const [teamShortName, setTeamShortName] = useState(entry?.teamShortName || [...(entry?.teamName ?? '')].slice(0, 3).join(''));
  const [shortNameEdited, setShortNameEdited] = useState(false);
  const [players, setPlayers] = useState(entry?.players?.map(p => p.name).join('\n') || '');
  const [busy, setBusy] = useState(false);
  const count = players.split('\n').map(s => s.trim()).filter(Boolean).length;
  return <Modal title={entry?.teamName ? '调整球队报名' : '提交球队报名'} subtitle="让你的球队拥有一个响亮的名字。每行填写一位球员。" onClose={onClose}>
    <form className="modal-body stack-form" onSubmit={async event => { event.preventDefault(); setBusy(true); try { await onSubmit({ teamName: teamName.trim(), teamShortName: teamShortName.trim(), players: players.split('\n').map(s => s.trim()).filter(Boolean) }); } finally { setBusy(false); } }}><label>球队名称<input required maxLength={60} value={teamName} onChange={e => { const name = e.target.value; setTeamName(name); if (!shortNameEdited) setTeamShortName([...name.trim()].slice(0, 3).join('')); }} placeholder="例如：银河十一人" /></label><label>队名简写 <span className="label-hint">最多 3 个字符 · 默认队名前 3 个字符</span><input required maxLength={3} value={teamShortName} onChange={e => { setShortNameEdited(true); setTeamShortName([...e.target.value].slice(0, 3).join('')); }} placeholder="例如：银河十" /></label><label>球员名单 <span className="label-hint">已填写 {count} 人 · 每行一位</span><textarea required rows={9} value={players} onChange={e => setPlayers(e.target.value)} placeholder={'姆巴佩\n贝林厄姆\n维尼修斯'} /></label><p className="hint">不同球队可以有同名球员，数据会按球队分别记录。生成赛程后名单将锁定。</p><div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>取消</button><button className="button button-primary" disabled={busy || !count}>{busy ? '提交中...' : '确认报名'} <ArrowRight size={16} /></button></div></form>
  </Modal>;
}
function ResultForm({ fixture, participants, suspensions, onSubmit, onMvpSubmit, onClose }) {
  const [homeScore, setHomeScore] = useState(fixture.homeScore ?? 0);
  const [awayScore, setAwayScore] = useState(fixture.awayScore ?? 0);
  const [goals, setGoals] = useState(fixture.goals?.map(g => ({ team: g.team, playerId: g.playerId, assistId: g.assistId })) || []);
  const [cards, setCards] = useState(fixture.cards?.map(c => ({ team: c.team, playerId: c.playerId, type: c.type })) || []);
  const [mvpPlayerId, setMvpPlayerId] = useState(fixture.mvpPlayerId ?? '');
  const [busy, setBusy] = useState(false);
  const home = participants.find(p => p.entryId === fixture.homeEntryId);
  const away = participants.find(p => p.entryId === fixture.awayEntryId);
  const playersFor = team => (team === 'home' ? home : away)?.players || [];
  const restricted = new Set(completed(fixture) ? [] : suspensions.filter(s => s.remaining > 0).map(s => s.playerId));
  const field = (index, fieldName, value) => setGoals(prev => prev.map((g, i) => i === index ? { ...g, [fieldName]: value, ...(fieldName === 'team' || fieldName === 'playerId' ? { assistId: null } : {}) } : g));
  const cardField = (index, key, value) => setCards(prev => prev.map((c, i) => i === index ? { ...c, [key]: value, ...(key === 'team' ? { playerId: null } : {}) } : c));
  return <Modal title="录入比赛赛果" subtitle={`第 ${fixture.round} 轮 · ${home?.teamName || '主队'} vs ${away?.teamName || '客队'}`} onClose={onClose} wide>
    <form className="modal-body result-form" onSubmit={async event => { event.preventDefault(); setBusy(true); try { await onSubmit({ homeScore: Number(homeScore), awayScore: Number(awayScore), mvpPlayerId: Number(mvpPlayerId), goals, cards }); } finally { setBusy(false); } }}>
      <div className="score-editor"><div><span className="team-avatar dark">{teamBadge(home)}</span><strong>{home?.teamName}</strong><small>HOME / 主场</small></div><input type="number" min="0" max="99" required aria-label="主队进球" value={homeScore} onChange={e => setHomeScore(e.target.value)} /><span className="score-colon">:</span><input type="number" min="0" max="99" required aria-label="客队进球" value={awayScore} onChange={e => setAwayScore(e.target.value)} /><div><span className="team-avatar dark">{teamBadge(away)}</span><strong>{away?.teamName}</strong><small>AWAY / 客场</small></div></div>
      <div className="editor-section mvp-editor"><div className="editor-section-title"><div><Medal size={18} /><strong>当场 MVP</strong><small>从主客队球员中选择一人</small></div></div><select required aria-label="当场 MVP" value={mvpPlayerId} onChange={e => setMvpPlayerId(e.target.value ? Number(e.target.value) : '')}><option value="" disabled>选择本场最佳球员</option>{[home, away].map((team, i) => <optgroup key={team?.entryId ?? i} label={team?.teamName || (i === 0 ? '主队' : '客队')}>{team?.players?.map(player => <option key={player.id} value={player.id} disabled={restricted.has(player.id)}>{player.name}{restricted.has(player.id) ? '（停赛）' : ''}</option>)}</optgroup>)}</select></div>
      <div className="editor-section"><div className="editor-section-title"><div><Target size={18} /><strong>进球记录</strong><small>需与比分一致，未署名进球可不选射手</small></div><button type="button" className="text-button" onClick={() => setGoals([...goals, { team: 'home', playerId: null, assistId: null }])}><Plus size={15} /> 添加进球</button></div><div className="event-list">{goals.length ? goals.map((g, i) => <div className="event-row" key={i}><span className="event-index">{orderLabel(i + 1)}</span><select aria-label="进球队伍" value={g.team} onChange={e => field(i, 'team', e.target.value)}><option value="home">{home?.teamName}</option><option value="away">{away?.teamName}</option></select><select aria-label="射手" value={g.playerId ?? ''} onChange={e => field(i, 'playerId', e.target.value ? Number(e.target.value) : null)}><option value="">乌龙球 / 未署名</option>{playersFor(g.team).map(p => <option key={p.id} value={p.id} disabled={restricted.has(p.id)}>{p.name}{restricted.has(p.id) ? '（停赛）' : ''}</option>)}</select><select aria-label="助攻球员" value={g.assistId ?? ''} onChange={e => field(i, 'assistId', e.target.value ? Number(e.target.value) : null)}><option value="">无助攻</option>{playersFor(g.team).filter(p => p.id !== g.playerId).map(p => <option key={p.id} value={p.id} disabled={restricted.has(p.id)}>{p.name}{restricted.has(p.id) ? '（停赛）' : ''}</option>)}</select><button type="button" className="icon-button remove-button" aria-label="删除进球" onClick={() => setGoals(goals.filter((_, n) => n !== i))}><X size={16} /></button></div>) : <div className="event-empty">暂无进球，点击右上方添加。</div>}</div></div>
      <div className="editor-section"><div className="editor-section-title"><div><Shield size={18} /><strong>纪律记录</strong><small>红黄牌与停赛自动计算</small></div><button type="button" className="text-button" onClick={() => setCards([...cards, { team: 'home', playerId: null, type: 'yellow' }])}><Plus size={15} /> 添加红黄牌</button></div><div className="event-list">{cards.length ? cards.map((c, i) => <div className="event-row card-event" key={i}><span className="event-index">{orderLabel(i + 1)}</span><select aria-label="球队" value={c.team} onChange={e => cardField(i, 'team', e.target.value)}><option value="home">{home?.teamName}</option><option value="away">{away?.teamName}</option></select><select required aria-label="领牌球员" value={c.playerId ?? ''} onChange={e => cardField(i, 'playerId', Number(e.target.value))}><option value="" disabled>选择球员</option>{playersFor(c.team).map(p => <option key={p.id} value={p.id} disabled={restricted.has(p.id)}>{p.name}{restricted.has(p.id) ? '（停赛）' : ''}</option>)}</select><select aria-label="牌型" value={c.type} onChange={e => cardField(i, 'type', e.target.value)}><option value="yellow">🟨 黄牌</option><option value="red">🟥 红牌</option></select><button type="button" className="icon-button remove-button" aria-label="删除红黄牌" onClick={() => setCards(cards.filter((_, n) => n !== i))}><X size={16} /></button></div>) : <div className="event-empty">暂无红黄牌记录。</div>}</div></div>
      <div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>取消</button>{completed(fixture) && <button type="button" className="button button-ghost" disabled={busy || !mvpPlayerId} onClick={async () => { setBusy(true); try { await onMvpSubmit(Number(mvpPlayerId)); } finally { setBusy(false); } }}>仅保存 MVP</button>}<button className="button button-primary" disabled={busy || !mvpPlayerId || goals.filter(g => g.team === 'home').length !== Number(homeScore) || goals.filter(g => g.team === 'away').length !== Number(awayScore)}>{busy ? '保存中...' : '保存赛果'} <Check size={16} /></button></div>
    </form>
  </Modal>;
}

function MatchRow({ fixture, participants, canEdit, onEdit }) {
  const home = participants.find(p => p.entryId === fixture.homeEntryId);
  const away = participants.find(p => p.entryId === fixture.awayEntryId);
  const played = completed(fixture);
  const mvpName = [home, away].flatMap(team => team?.players || []).find(player => player.id === fixture.mvpPlayerId)?.name;
  return <div className="match-row"><div className="match-status"><span className={played ? 'played-dot' : 'scheduled-dot'} />{played ? '已结束' : '待开赛'}</div><div className="match-team left"><span>{home?.teamName || '主队'}</span><span className="team-avatar mini">{teamBadge(home)}</span></div><div className={`match-score ${played ? '' : 'unplayed'}`}>{played ? `${fixture.homeScore} : ${fixture.awayScore}` : 'VS'}{mvpName && <small className="match-mvp" title={`当场 MVP：${mvpName}`}>★ {mvpName}</small>}</div><div className="match-team right"><span className="team-avatar mini alt">{teamBadge(away)}</span><span>{away?.teamName || '客队'}</span></div><div className="match-action">{canEdit ? <button className="icon-button" onClick={() => onEdit(fixture)} title={played ? '修改赛果' : '录入赛果'} aria-label="录入赛果"><ArrowRight size={17} /></button> : <span>{played ? 'FT' : '—'}</span>}</div></div>;
}
function StandingsTable({ rows = [], compact = false }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>排名</th><th>球队</th><th title="场次">场</th><th title="胜">胜</th><th title="平">平</th><th title="负">负</th>{!compact && <><th title="进球">进</th><th title="失球">失</th></>}<th title="净胜球">净胜</th><th className="points-head">积分</th></tr></thead><tbody>{rows.map((row, i) => <tr key={row.entryId}><td><span className={`rank-number ${i < 3 ? 'top' : ''}`}>{orderLabel(i + 1)}</span></td><td><div className="table-team"><span className="team-avatar mini">{teamBadge(row)}</span><strong>{row.teamName || '等待球队报名'}</strong></div></td><td>{row.played}</td><td>{row.win}</td><td>{row.draw}</td><td>{row.loss}</td>{!compact && <><td>{row.gf}</td><td>{row.ga}</td></>}<td>{row.gd > 0 ? '+' : ''}{row.gd}</td><td><strong className="points-cell">{row.points}</strong></td></tr>)}</tbody></table></div>;
}
function Leaderboard({ title, subtitle, icon: Icon, rows = [], metric, unit, color = 'lime' }) {
  return <div className="surface leaderboard"><div className="leader-header"><span className={`leader-icon ${color}`}><Icon size={19} /></span><div><h3>{title}</h3><p>{subtitle}</p></div></div>{rows.length ? <div className="leader-rows">{rows.slice(0, 8).map((r, i) => <div className="leader-row" key={r.playerId}><span className="leader-place">{orderLabel(i + 1)}</span><div className="leader-person"><strong>{r.playerName}</strong><small>{r.teamName}</small></div><strong className="leader-value">{r[metric]}<small>{unit}</small></strong></div>)}</div> : <div className="leader-empty">暂无数据 · 比赛开始后自动更新</div>}</div>;
}

function AccountApprovals({ users, onDecision }) {
  const pending = users.filter(u => u.approvalStatus === 'pending');
  const rejected = users.filter(u => u.approvalStatus === 'rejected');
  return <section className="surface section-card approval-card">
    <div className="section-header"><div><span className="section-eyebrow">REGISTRATION REQUESTS</span><h2>账号注册审核 <span className="heading-count">{orderLabel(pending.length)}</span></h2></div><Pill tone={pending.length ? 'amber' : 'green'}>{pending.length ? `${pending.length} 个待处理` : '全部已处理'}</Pill></div>
    {pending.length ? <div className="approval-list">{pending.map(account => <div className="approval-row" key={account.id}><span className="team-avatar mini">{initials(account.displayName)}</span><div className="approval-person"><strong>{account.displayName}</strong><small>@{account.username}</small></div><Pill tone="amber">等待审核</Pill><div className="approval-actions"><button className="button button-ghost" onClick={() => onDecision(account.id, 'rejected')}>拒绝</button><button className="button button-primary" onClick={() => onDecision(account.id, 'approved')}><Check size={15} /> 通过</button></div></div>)}</div> : <p className="hint">暂无待审核的注册申请。新用户提交申请后会显示在这里。</p>}
    {rejected.length > 0 && <div className="rejected-requests"><span className="section-eyebrow">未通过的申请</span>{rejected.map(account => <div className="approval-row" key={account.id}><span className="team-avatar mini">{initials(account.displayName)}</span><div className="approval-person"><strong>{account.displayName}</strong><small>@{account.username}</small></div><Pill tone="red">未通过</Pill><button className="text-button" onClick={() => onDecision(account.id, 'approved')}>改为通过 <ArrowRight size={15} /></button></div>)}</div>}
  </section>;
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const [view, setView] = useState('dashboard');
  const [seasons, setSeasons] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [users, setUsers] = useState([]);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [round, setRound] = useState(1);
  const [rankingTab, setRankingTab] = useState('goals');
  const [mobileMenu, setMobileMenu] = useState(false);
  const admin = user?.role === 'admin';
  const notify = (message, error = false) => { setToast({ message, error }); setTimeout(() => setToast(null), 4200); };
  const loadSeasons = useCallback(async () => { const data = await API('/seasons'); setSeasons(data.seasons); setSelectedId(current => current || data.seasons[0]?.id || null); }, []);
  const loadUsers = useCallback(async () => { const data = await API('/users'); setUsers(data.users); }, []);
  const loadDetail = useCallback(async id => { if (!id) { setDetail(null); return; } const data = await API(`/seasons/${id}`); setDetail(data); }, []);
  useEffect(() => { API('/auth/me').then(({ user: current }) => setUser(current)).catch(() => setUser(null)); }, []);
  useEffect(() => { if (!user) return; loadSeasons().catch(err => notify(err.message, true)); if (user.role === 'admin') loadUsers().catch(err => notify(err.message, true)); }, [user, loadSeasons, loadUsers]);
  useEffect(() => { if (user && selectedId) { setDetail(null); loadDetail(selectedId).catch(err => notify(err.message, true)); setRound(1); } }, [selectedId, user, loadDetail]);
  const participants = detail?.participants || [];
  const fixtures = sortFixtures(detail?.fixtures || []);
  const standings = detail?.standings || [];
  const leaders = detail?.leaders || { scorers: [], assists: [], mvps: [], cards: [] };
  const suspensions = detail?.suspensions || [];
  const season = detail?.season;
  const myEntry = participants.find(p => p.userId === user?.id);
  const rounds = Math.max(0, ...fixtures.map(f => f.round));
  const nextFixtures = fixtures.filter(f => !completed(f));
  const totalPlayed = fixtures.filter(completed).length;
  const leadingTeam = standings[0];
  const leadingScorer = leaders.scorers[0];
  const tabNavigate = target => { setView(target); setMobileMenu(false); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  async function action(operation, success) {
    try { await operation(); setModal(null); await loadSeasons(); if (selectedId) await loadDetail(selectedId); if (admin) await loadUsers(); notify(success); }
    catch (err) { notify(err.message, true); }
  }
  const title = pages[view]?.[0] || '赛事总览';
  const subtitle = pages[view]?.[1] || '';
  if (user === undefined) return <div className="loading-screen"><span className="brand-mark"><Activity size={24} /></span><p>正在进入联赛中心...</p></div>;
  if (!user) return <AuthScreen onAuth={setUser} />;

  return <div className="app-shell">
    {mobileMenu && <div className="mobile-overlay" onClick={() => setMobileMenu(false)} />}
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><span className="brand-mark"><Activity size={24} strokeWidth={2.5} /></span><span>THE <strong>TOUCHLINE</strong><small>FC27 UT LEAGUE HUB</small></span></div>
      <div className="sidebar-label">WORKSPACE / 工作区</div><nav className="sidebar-nav">{nav.map(item => <button key={item.id} className={`nav-item ${view === item.id ? 'active' : ''}`} onClick={() => tabNavigate(item.id)}><item.icon size={18} strokeWidth={1.9} /><span>{item.label}</span>{view === item.id && <span className="nav-indicator" />}</button>)}<div className="nav-divider" /><div className="sidebar-label mini-label">ACCOUNT / 账号</div>{admin && <button className={`nav-item ${view === 'admin' ? 'active' : ''}`} onClick={() => tabNavigate('admin')}><ShieldCheck size={18} /><span>账号管理</span></button>}<button className={`nav-item ${view === 'settings' ? 'active' : ''}`} onClick={() => tabNavigate('settings')}><Settings2 size={18} /><span>账号设置</span></button></nav>
      <div className="sidebar-bottom"><div className="sidebar-promo"><span className="promo-spark"><Sparkles size={18} /></span><strong>赛场，由你定义。</strong><p>从第一场哨响到最后的冠军时刻。</p><span className="promo-arrow">↗</span></div><div className="sidebar-profile"><span className="profile-avatar">{initials(user.displayName || user.username)}</span><div><strong>{user.displayName || user.username}</strong><small>{admin ? '联赛管理员' : `@${user.username}`}</small></div><button className="icon-button" aria-label="退出登录" title="退出登录" onClick={async () => { try { await API('/auth/logout', { method: 'POST' }); } finally { setUser(null); setSeasons([]); setSelectedId(null); setDetail(null); setView('dashboard'); } }}><LogOut size={17} /></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="topbar-start"><button className="mobile-menu icon-button" onClick={() => setMobileMenu(true)} aria-label="打开菜单"><Menu size={22} /></button><span>FC27 UT</span><ChevronRight size={14} /><strong>{title}</strong></div><div className="topbar-actions"><span className="topbar-date"><span className="live-dot" /> LEAGUE HUB</span><span className="topbar-divider" /><span className="topbar-avatar">{initials(user.displayName || user.username)}</span></div></header>
      <div className="content-wrap"><div className="page-heading"><div><span className="eyebrow">THE TOUCHLINE / {view.toUpperCase()}</span><h1>{title}<span className="heading-period">.</span></h1><p>{subtitle}</p></div><div className="heading-actions">{seasons.length > 0 && !['admin', 'settings'].includes(view) && <div className="select-wrap"><Trophy size={16} /><select aria-label="选择赛季" value={selectedId || ''} onChange={e => setSelectedId(Number(e.target.value))}>{seasons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><ChevronDown size={15} /></div>}{admin && ['dashboard', 'seasons'].includes(view) && <button className="button button-primary" onClick={() => setModal({ type: 'create' })}><Plus size={17} /> 新建赛季</button>}</div></div>

      {view === 'dashboard' && <>
        <div className="welcome-banner"><div className="banner-copy"><span className="banner-kicker"><span className="live-dot" /> THE GAME IS ON</span><h2>每一场比赛，<br /><em>都是新的故事。</em></h2><p>{season ? `${season.name} 已集结 ${participants.length} 支队伍，准备迎接下一次交锋。` : '新赛季正在等待开场哨。集结你的队伍，开始书写属于你们的联赛故事。'}</p><button className="button button-light" onClick={() => tabNavigate(season ? 'fixtures' : 'seasons')}>{season ? '查看本赛季赛程' : '探索赛季'} <ArrowRight size={17} /></button></div><div className="banner-art" aria-hidden="true"><div className="pitch-circle"><div className="pitch-center" /><div className="pitch-line vertical" /><div className="pitch-line horizontal" /><span className="pitch-point one" /><span className="pitch-point two" /><span className="pitch-point three" /><span className="pitch-point four" /></div><span className="banner-big-number">27</span></div><div className="banner-corner">EST. 2026 / FC27 UT <ArrowDownRight size={18} /></div></div>
        <div className="stats-grid"><div className="stat-card"><div className="stat-top"><span className="stat-icon lime"><Trophy size={19} /></span><span className="stat-overline">01 / SEASON</span></div><strong>{seasons.length.toString().padStart(2, '0')}</strong><span>联赛赛季</span><small>从这里开启每一个新征程</small></div><div className="stat-card"><div className="stat-top"><span className="stat-icon lavender"><UsersRound size={19} /></span><span className="stat-overline">02 / TEAMS</span></div><strong>{participants.length.toString().padStart(2, '0')}</strong><span>参与球队</span><small>{participants.filter(p => p.status === 'registered').length} 支已完成报名</small></div><div className="stat-card"><div className="stat-top"><span className="stat-icon peach"><Swords size={19} /></span><span className="stat-overline">03 / MATCHES</span></div><strong>{totalPlayed.toString().padStart(2, '0')}<small> / {fixtures.length}</small></strong><span>已完成比赛</span><small>{nextFixtures.length} 场对决等待开赛</small></div><div className="stat-card"><div className="stat-top"><span className="stat-icon sky"><Target size={19} /></span><span className="stat-overline">04 / GOALS</span></div><strong>{fixtures.filter(completed).reduce((sum, f) => sum + f.homeScore + f.awayScore, 0).toString().padStart(2, '0')}</strong><span>总进球数</span><small>每一个进球都有名字</small></div></div>
        {myEntry && season?.status === 'registration' && <div className="notice-bar"><span className="notice-icon"><ClipboardList size={19} /></span><div><strong>{myEntry.status === 'registered' ? '你的球队已报名' : '你收到一份参赛邀请'}</strong><p>{myEntry.status === 'registered' ? '赛程生成前，你可以修改球队名称和球员名单。' : '填写球队名称和球员名单，即可加入本赛季。'}</p></div><button className="button button-dark" onClick={() => setModal({ type: 'register' })}>{myEntry.status === 'registered' ? '修改报名' : '立即报名'} <ArrowRight size={15} /></button></div>}
        <div className="dashboard-grid"><section className="surface section-card"><div className="section-header"><div><span className="section-eyebrow">MATCH CENTER</span><h2>近期赛程</h2></div><button className="link-button" onClick={() => tabNavigate('fixtures')}>全部赛程 <ArrowRight size={16} /></button></div>{fixtures.length ? <div className="match-list">{(nextFixtures.length ? nextFixtures : fixtures.slice(-3)).slice(0, 3).map(f => <MatchRow key={f.id} fixture={f} participants={participants} canEdit={admin || [f.homeEntryId, f.awayEntryId].includes(myEntry?.entryId)} onEdit={f => setModal({ type: 'result', fixture: f })} />)}</div> : <Empty icon={CalendarDays} title="赛程尚未生成" description="完成球队报名后，管理员可以一键生成赛程。" />}</section><section className="surface section-card spotlight-card"><div className="section-header"><div><span className="section-eyebrow">IN THE SPOTLIGHT</span><h2>焦点时刻</h2></div><Flame size={19} /></div><div className="spotlight-item"><span className="spotlight-label">积分领跑</span><div className="spotlight-row"><span className="spotlight-icon"><Trophy size={22} /></span><div><strong>{leadingTeam?.teamName || '等待揭晓'}</strong><small>{leadingTeam ? `${leadingTeam.points} 积分 · ${leadingTeam.played} 场比赛` : '赛季开始后揭晓'}</small></div><ArrowRight size={16} /></div></div><div className="spotlight-item"><span className="spotlight-label">最佳射手</span><div className="spotlight-row"><span className="spotlight-icon peach"><Target size={22} /></span><div><strong>{leadingScorer?.playerName || '等待揭晓'}</strong><small>{leadingScorer ? `${leadingScorer.teamName} · ${leadingScorer.goals} 粒进球` : '首粒进球即将诞生'}</small></div><ArrowRight size={16} /></div></div><div className="spotlight-footer" onClick={() => tabNavigate('rankings')}>探索全部球员榜单 <ArrowRight size={15} /></div></section></div>
        <div className="dashboard-grid bottom-grid"><section className="surface section-card"><div className="section-header"><div><span className="section-eyebrow">THE TABLE</span><h2>积分榜速览</h2></div><button className="link-button" onClick={() => tabNavigate('standings')}>完整榜单 <ArrowRight size={16} /></button></div>{standings.length ? <StandingsTable compact rows={standings.slice(0, 5)} /> : <Empty icon={BarChart3} title="榜单等待开启" description="生成赛程后，在这里查看球队排名。" />}</section><section className="surface section-card note-card"><span className="note-icon"><ShieldCheck size={22} /></span><span className="section-eyebrow">FAIR PLAY, GREAT GAMES</span><h2>好比赛，<br />从公平开始。</h2><p>主客场双循环，让每支球队都有平等的机会。赛果、榜单和停赛状态同步更新，把热爱交给比赛本身。</p><div className="note-bottom">PLAY HARD. PLAY FAIR. <span>↗</span></div></section></div>
      </>}

      {view === 'seasons' && <><div className="section-intro"><div><span className="section-eyebrow">SEASON DIRECTORY</span><h2>所有赛季 <span>{orderLabel(seasons.length)}</span></h2></div><p>从邀请参赛者，到见证冠军诞生。</p></div>{seasons.length ? <div className="seasons-grid">{seasons.map((s, i) => <button className={`season-card ${s.id === selectedId ? 'selected' : ''}`} key={s.id} onClick={() => { setSelectedId(s.id); setView('teams'); }}><div className="season-card-top"><span>SEASON {orderLabel(seasons.length - i)}</span><Pill tone={s.status === 'registration' ? 'amber' : 'green'}>{s.status === 'completed' ? '赛季已结束' : s.status === 'active' ? '赛季进行中' : '等待开赛'}</Pill></div><span className="season-card-icon"><Trophy size={28} /></span><h3>{s.name}</h3><div className="season-card-meta"><span><UsersRound size={15} /> {s.registeredCount}/{s.participantCount} 支球队已报名</span><span><Swords size={15} /> {s.completedCount}/{s.matchCount} 场已完成</span></div><div className="season-card-link">进入赛季 <ArrowRight size={18} /></div></button>)}</div> : <Empty title="还没有赛季" description={admin ? '点击右上角“新建赛季”，挑选参赛账号，开始第一届联赛。' : '等待管理员创建赛季并邀请你参加。'} action={admin && <button className="button button-primary" onClick={() => setModal({ type: 'create' })}><Plus size={16} /> 创建第一个赛季</button>} />}{season && <div className="flow-panel"><span className="section-eyebrow">HOW IT WORKS</span><div className="flow-steps"><div><span>01</span><strong>邀请参赛</strong><small>管理员选择参与账号</small></div><ArrowRight size={18} /><div><span>02</span><strong>球队报名</strong><small>填写队名与球员名单</small></div><ArrowRight size={18} /><div><span>03</span><strong>生成赛程</strong><small>随机主客场双循环</small></div><ArrowRight size={18} /><div><span>04</span><strong>追逐冠军</strong><small>录入赛果，榜单实时更新</small></div></div></div>}</>}

      {view === 'fixtures' && <>{season ? <><div className="season-strip"><div><span className="strip-kicker">CURRENT SEASON</span><strong>{season.name}</strong><span>{fixtures.length ? `${rounds} 轮赛程 · ${fixtures.length} 场比赛` : `${participants.filter(p => p.status === 'registered').length}/${participants.length} 支队伍完成报名`}</span></div><Pill tone={season.status === 'registration' ? 'amber' : 'green'}>{season.status === 'completed' ? '已结束' : season.status === 'active' ? '进行中' : '报名阶段'}</Pill></div>{fixtures.length ? <div className="surface fixtures-panel"><div className="section-header fixtures-header"><div><span className="section-eyebrow">MATCHDAY {orderLabel(round)}</span><h2>第 {round} 轮对决</h2></div><div className="round-controls"><button className="icon-button" disabled={round <= 1} onClick={() => setRound(round - 1)} aria-label="上一轮"><ChevronLeft size={20} /></button><select aria-label="选择轮次" value={round} onChange={e => setRound(Number(e.target.value))}>{Array.from({ length: rounds }, (_, i) => <option value={i + 1} key={i}>第 {i + 1} 轮</option>)}</select><button className="icon-button" disabled={round >= rounds} onClick={() => setRound(round + 1)} aria-label="下一轮"><ChevronRight size={20} /></button></div></div><div className="round-label"><span>ROUND {orderLabel(round)}</span><span>{fixtures.filter(f => f.round === round).filter(completed).length} / {fixtures.filter(f => f.round === round).length} 已结束</span></div><div className="match-list full-list">{fixtures.filter(f => f.round === round).map(f => <MatchRow key={f.id} fixture={f} participants={participants} canEdit={admin || [f.homeEntryId, f.awayEntryId].includes(myEntry?.entryId)} onEdit={fixture => setModal({ type: 'result', fixture })} />)}</div><div className="fixture-help"><CircleHelp size={16} /> 首次录入请按球队赛程顺序；已完成赛果可修改，影响后续停赛记录的改动会被拦截。</div></div> : <div className="surface section-card"><Empty icon={CalendarDays} title="赛程即将揭晓" description="所有受邀球队完成报名后，管理员即可生成主客场双循环赛程。" action={admin && participants.length >= 2 && <button className="button button-primary" disabled={participants.some(p => p.status !== 'registered')} onClick={() => action(() => API(`/seasons/${selectedId}/schedule`, { method: 'POST' }), '赛程已生成，比赛即将开始！')}><Sparkles size={16} /> 随机生成赛程</button>} /></div>}</> : <Empty icon={CalendarDays} title="暂无赛程" description="先创建或加入一个赛季。" />}</>}

      {view === 'standings' && <>{season ? <><div className="table-hero"><div><span className="section-eyebrow">LEAGUE TABLE / {season.name}</span><h2>冠军之路，<br /><em>由每一分铺就。</em></h2></div><span className="table-hero-icon"><Trophy size={52} strokeWidth={1.2} /></span></div><div className="surface standings-panel"><div className="section-header"><div><span className="section-eyebrow">OFFICIAL STANDINGS</span><h2>联赛积分榜</h2></div><Pill tone="green">实时更新</Pill></div>{standings.length ? <StandingsTable rows={standings} /> : <Empty icon={BarChart3} title="暂无排名" description="待球队完成报名并生成赛程后显示积分榜。" />}<div className="table-legend"><span><i className="legend-block" /> 前三名</span><span>胜 3 分 · 平 1 分 · 负 0 分</span><span>按积分、净胜球、进球数排序</span></div></div></> : <Empty title="暂无联赛" description="请先创建或加入一个赛季。" />}</>}

      {view === 'rankings' && <>{season ? <><div className="ranking-hero"><span className="ranking-hero-icon"><Medal size={35} /></span><div><span className="section-eyebrow">THE INDIVIDUAL GAME</span><h2>出色的个人，成就伟大的比赛。</h2><p>每一次进球、每一次助攻，都写进赛季的故事里。</p></div></div><div className="ranking-tabs"><button className={rankingTab === 'goals' ? 'active' : ''} onClick={() => setRankingTab('goals')}><Target size={16} /> 射手榜</button><button className={rankingTab === 'assists' ? 'active' : ''} onClick={() => setRankingTab('assists')}><Sparkles size={16} /> 助攻榜</button><button className={rankingTab === 'mvps' ? 'active' : ''} onClick={() => setRankingTab('mvps')}><Medal size={16} /> MVP 次数榜</button><button className={rankingTab === 'cards' ? 'active' : ''} onClick={() => setRankingTab('cards')}><Shield size={16} /> 红黄牌榜</button></div>{rankingTab === 'cards' ? <div className="surface section-card"><div className="section-header"><div><span className="section-eyebrow">DISCIPLINE REPORT</span><h2>红黄牌 & 停赛</h2></div><Pill tone="amber">3 黄 / 红牌停赛</Pill></div>{leaders.cards.length ? <div className="table-scroll"><table className="data-table discipline-table"><thead><tr><th>排名</th><th>球员</th><th>球队</th><th>黄牌</th><th>红牌</th><th>待执行停赛</th></tr></thead><tbody>{leaders.cards.map((p, i) => { const suspension = suspensions.find(s => s.playerId === p.playerId); return <tr key={p.playerId}><td><span className="rank-number">{orderLabel(i + 1)}</span></td><td><strong>{p.playerName}</strong></td><td>{p.teamName}</td><td><span className="yellow-card" /> {p.yellows}</td><td><span className="red-card" /> {p.reds}</td><td>{suspension?.remaining > 0 ? <Pill tone="red">停赛 {suspension.remaining} 场</Pill> : <span className="muted">—</span>}</td></tr>; })}</tbody></table></div> : <Empty icon={Shield} title="暂无红黄牌" description="纪律数据将在赛果录入后自动更新。" />}<p className="rule-note"><CircleHelp size={16} /> 每累计 3 张黄牌、直接红牌或单场两黄，将停赛下一场。</p></div> : <div className="leaderboard-grid"><Leaderboard title={rankingTab === 'goals' ? '赛季射手榜' : rankingTab === 'assists' ? '赛季助攻榜' : 'MVP 次数榜'} subtitle={rankingTab === 'goals' ? 'TOP SCORERS' : rankingTab === 'assists' ? 'TOP PLAYMAKERS' : 'MATCH MVP AWARDS'} icon={rankingTab === 'goals' ? Target : rankingTab === 'assists' ? Sparkles : Medal} rows={rankingTab === 'goals' ? leaders.scorers : rankingTab === 'assists' ? leaders.assists : leaders.mvps} metric={rankingTab === 'goals' ? 'goals' : rankingTab === 'assists' ? 'assists' : 'mvps'} unit={rankingTab === 'goals' ? '球' : '次'} /><div className="ranking-side"><div className="ranking-quote"><span>“</span><h3>数据会说话，<br />但热爱不需要证明。</h3><p>THE BEAUTIFUL GAME / FC27 UT</p></div><div className="surface ranking-rule"><ShieldCheck size={24} /><strong>每一个名字都被认真记录</strong><p>同名球员依然属于各自的球队，进球和助攻绝不会混淆。</p></div></div></div>}</> : <Empty title="暂无球员榜单" description="请先创建或加入一个赛季。" />}</>}

      {view === 'teams' && <>{season ? <><div className="season-strip"><div><span className="strip-kicker">CLUB DIRECTORY</span><strong>{season.name}</strong><span>{participants.filter(p => p.status === 'registered').length} / {participants.length} 支球队已完成报名</span></div><div className="strip-actions">{admin && season.status === 'registration' && <button className="button button-outline-light" onClick={() => setModal({ type: 'invite' })}><Plus size={16} /> 邀请成员</button>}{myEntry && season.status === 'registration' && <button className="button button-outline-light" onClick={() => setModal({ type: 'register' })}>{myEntry.status === 'registered' ? '修改报名' : '立即报名'} <ArrowRight size={16} /></button>}</div></div>{participants.length ? <div className="teams-grid">{participants.map((p, i) => <div className="team-card" key={p.entryId}><div className="team-card-head"><span>CLUB / {orderLabel(i + 1)}</span><Pill tone={p.status === 'registered' ? 'green' : 'amber'}>{p.status === 'registered' ? '已报名' : '待报名'}</Pill></div><div className="team-card-identity"><span className={`team-avatar large ${i % 3 === 1 ? 'purple' : i % 3 === 2 ? 'orange' : ''}`}>{teamBadge(p)}</span><div><h3>{p.teamName || '等待球队报名'}</h3><p>经理 · {p.displayName || p.username} <span>@{p.username}</span></p></div></div><div className="team-card-roster"><div><span>球员名单</span><strong>{p.players.length} 人</strong></div>{p.players.length ? <div className="roster-chips">{p.players.map(player => <span key={player.id}>{player.name}{suspensions.find(s => s.playerId === player.id)?.remaining > 0 && <i title="下场停赛">!</i>}</span>)}</div> : <p>尚未提交球员名单</p>}</div></div>)}</div> : <Empty icon={UsersRound} title="尚无参赛球队" description="邀请成员加入赛季，开始组建球队。" />}{admin && season.status === 'registration' && <div className="bottom-cta"><div><span className="section-eyebrow">READY TO KICK OFF?</span><h3>球队集结完毕，就让比赛开始。</h3><p>随机生成每轮主客场对决，每两支球队各交手两次。</p></div><button className="button button-primary" disabled={participants.length < 2 || participants.some(p => p.status !== 'registered')} onClick={() => action(() => API(`/seasons/${selectedId}/schedule`, { method: 'POST' }), '赛程已生成，比赛即将开始！')}><Sparkles size={17} /> 生成赛程</button></div>}</> : <Empty icon={UsersRound} title="暂无参赛球队" description="请先创建或加入一个赛季。" />}</>}

      {view === 'admin' && (admin ? <div className="admin-sections"><AccountApprovals users={users} onDecision={(id, decision) => action(() => API(`/users/${id}/approval`, { method: 'PUT', body: { decision } }), decision === 'approved' ? '账号已通过审核，现在可以登录' : '账号申请已拒绝')} /><div className="surface section-card"><div className="section-header"><div><span className="section-eyebrow">ACCESS & MEMBERS</span><h2>平台账号 <span className="heading-count">{orderLabel(users.length)}</span></h2></div><Pill tone="green"><Crown size={13} /> 管理员权限</Pill></div><div className="table-scroll"><table className="data-table users-table"><thead><tr><th>成员</th><th>用户名</th><th>角色</th><th>账号状态</th><th>操作</th></tr></thead><tbody>{users.map(u => <tr key={u.id}><td><div className="table-team"><span className="team-avatar mini">{initials(u.displayName || u.username)}</span><strong>{u.displayName || u.username}</strong></div></td><td className="muted">@{u.username}</td><td>{u.role === 'admin' ? <Pill tone="green">管理员</Pill> : <Pill>参赛成员</Pill>}</td><td>{u.approvalStatus === 'pending' ? <Pill tone="amber">待审核</Pill> : u.approvalStatus === 'rejected' ? <Pill tone="red">未通过</Pill> : <span className={`status-line ${u.active ? '' : 'disabled'}`}><i />{u.active ? '正常' : '已停用'}</span>}</td><td>{u.approvalStatus === 'approved' && u.id !== user.id && u.role !== 'admin' ? <button className="text-button" onClick={() => action(() => API(`/users/${u.id}/status`, { method: 'PUT', body: { active: !u.active } }), u.active ? '账号已停用' : '账号已恢复')}>{u.active ? '停用' : '启用'}</button> : <span className="muted">—</span>}</td></tr>)}</tbody></table></div><p className="rule-note"><ShieldCheck size={16} /> 管理员账号 lzx 拥有平台最高权限，不可停用；普通账号注册需经管理员审核通过后才能登录。</p></div></div> : <Empty icon={LockKeyhole} title="无权访问" description="此页面仅管理员可见。" />)}

      {view === 'settings' && <SettingsPage user={user} onUpdate={updated => { setUser(updated); notify('资料已更新'); }} onSignedOut={() => { setUser(null); setSeasons([]); setSelectedId(null); setDetail(null); setView('dashboard'); }} notify={notify} />}
      <footer className="page-footer"><span>THE TOUCHLINE <i>/</i> FC27 UT LEAGUE HUB</span><span>BUILT FOR THE BEAUTIFUL GAME <span className="footer-star">✳</span></span></footer></div>
    </main>
    {toast && <div className={`toast ${toast.error ? 'toast-error' : ''}`} role="status">{toast.error ? <CircleHelp size={18} /> : <Check size={18} />}{toast.message}<button aria-label="关闭提示" onClick={() => setToast(null)}><X size={15} /></button></div>}
    {modal?.type === 'create' && <SeasonForm users={users} onClose={() => setModal(null)} onSubmit={async body => { try { const data = await API('/seasons', { method: 'POST', body }); setModal(null); await loadSeasons(); setSelectedId(data.season?.id || data.id); setView('teams'); notify('新赛季已创建，等待球队报名！'); } catch (err) { notify(err.message, true); } }} />}
    {modal?.type === 'invite' && <InviteForm users={users} participants={participants} onClose={() => setModal(null)} onSubmit={body => action(() => API(`/seasons/${selectedId}/invite`, { method: 'POST', body }), '邀请已发送')} />}
    {modal?.type === 'register' && <RegisterForm entry={myEntry} onClose={() => setModal(null)} onSubmit={body => action(() => API(`/seasons/${selectedId}/register`, { method: 'POST', body }), '球队报名已保存')} />}
    {modal?.type === 'result' && <ResultForm fixture={modal.fixture} participants={participants} suspensions={suspensions} onClose={() => setModal(null)} onSubmit={body => action(() => API(`/fixtures/${modal.fixture.id}/result`, { method: 'PUT', body }), '赛果已保存，榜单同步更新')} onMvpSubmit={mvpPlayerId => action(() => API(`/fixtures/${modal.fixture.id}/mvp`, { method: 'PUT', body: { mvpPlayerId } }), '当场 MVP 已更新，榜单同步更新')} />}
  </div>;
}

function SettingsPage({ user, onUpdate, onSignedOut, notify }) {
  const [displayName, setDisplayName] = useState(user.displayName || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState('');
  return <div className="settings-grid"><section className="surface settings-card"><div className="settings-card-heading"><span className="settings-icon"><UserRound size={20} /></span><div><span className="section-eyebrow">YOUR PROFILE</span><h2>个人资料</h2></div></div><div className="profile-summary"><span className="profile-avatar big">{initials(user.displayName || user.username)}</span><div><strong>{user.displayName || user.username}</strong><small>@{user.username} · {user.role === 'admin' ? '管理员' : '参赛成员'}</small></div></div><form className="stack-form" onSubmit={async e => { e.preventDefault(); setSaving('profile'); try { const result = await API('/profile', { method: 'PUT', body: { displayName: displayName.trim() } }); onUpdate(result.user); } catch (err) { notify(err.message, true); } finally { setSaving(''); } }}><label>显示名称<input required maxLength={40} value={displayName} onChange={e => setDisplayName(e.target.value)} /></label><label>用户名<input value={user.username} disabled /><span className="label-hint">用户名暂不支持修改</span></label><button className="button button-dark" disabled={saving === 'profile'}>保存资料 <ArrowRight size={16} /></button></form></section><section className="surface settings-card"><div className="settings-card-heading"><span className="settings-icon lavender"><LockKeyhole size={20} /></span><div><span className="section-eyebrow">ACCOUNT SECURITY</span><h2>修改密码</h2></div></div><p className="settings-intro">使用安全、独特的密码保护你的球队和比赛数据。</p><form className="stack-form" onSubmit={async e => { e.preventDefault(); setSaving('password'); try { await API('/auth/password', { method: 'PUT', body: { currentPassword, newPassword } }); setCurrentPassword(''); setNewPassword(''); onSignedOut(); } catch (err) { notify(err.message, true); } finally { setSaving(''); } }}><label>当前密码<input required type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} placeholder="输入当前密码" /></label><label>新密码<input required type="password" minLength={8} autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="至少 8 位新密码" /></label><button className="button button-dark" disabled={saving === 'password'}>更新密码 <ArrowRight size={16} /></button></form></section></div>;
}
