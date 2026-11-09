/* 破天宗 · 云服务层
 * 账号、存档、榜单、兑换码。
 */

const PUBLIC_CONFIG = {
  endpoint: 'https://potian-sect.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_VAGgbXsD36Il9ImstxMN8y_ov7XC2ckFiMYKQB442ggUv4v6ArwZbKW',
};

let cloud = null;
let currentUid = null;

export function getCloud() {
  if (cloud) return cloud;
  const factory = window.WorkBuddyCloud && window.WorkBuddyCloud.createWorkBuddyCloud;
  if (typeof factory !== 'function') {
    throw new Error('云端组件未能载入，请检查网络后刷新页面');
  }
  cloud = factory({
    endpoint: PUBLIC_CONFIG.endpoint,
    oauthRelayBaseUrl: PUBLIC_CONFIG.oauthRelayBaseUrl,
    publishableKey: PUBLIC_CONFIG.publishableKey,
  });
  return cloud;
}

/* ---------- 账号 ---------- */
export async function currentSession() {
  try {
    const { data, error } = await getCloud().auth.getSession();
    if (error) return null;
    currentUid = data && data.user ? data.user.id : null;
    return data || null;
  } catch (e) {
    return null;
  }
}

export async function signOut() {
  try { await getCloud().auth.signOut(); } catch (e) { /* ignore */ }
}

let pendingOtp = null;

export async function sendOtp({ email, phone }) {
  const c = getCloud();
  const payload = email ? { email } : { phone };
  const { data, error } = await c.auth.sendOtp(payload);
  if (error) return { ok: false, msg: friendly(error) };
  pendingOtp = { kind: email ? 'email' : 'phone', value: email || phone, verificationId: data.verificationId, isExistingUser: data.isExistingUser };
  return { ok: true };
}

export async function verifyOtp(code) {
  if (!pendingOtp) return { ok: false, msg: '请先获取验证码' };
  const c = getCloud();
  const { data, error } = await c.auth.verifyOtp({
    [pendingOtp.kind]: pendingOtp.value,
    verificationId: pendingOtp.verificationId,
    isExistingUser: pendingOtp.isExistingUser,
    token: code,
  });
  if (error) return { ok: false, msg: friendly(error) };
  pendingOtp = null;
  return { ok: true, session: data };
}

export async function signInWorkBuddy() {
  const c = getCloud();
  const back = new URL(location.href);
  back.pathname = '/';
  for (const k of ['code', 'state', 'provider']) back.searchParams.delete(k);
  const { data, error } = await c.auth.signInWithOAuth({ provider: 'workbuddy', redirectTo: back.toString() });
  if (error) return { ok: false, msg: friendly(error) };
  location.assign(data.url);
  return { ok: true, redirecting: true };
}

/* OAuth / 验证码回调分发 */
export async function handleCallback() {
  const url = new URL(location.href);
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return { handled: false };
  const provider = url.searchParams.get('provider');
  if (provider !== 'workbuddy' && provider !== 'wechat') return { handled: false, error: '授权回调缺少登录方式标识' };
  const c = getCloud();
  const fn = provider === 'workbuddy' ? c.auth.handleWorkBuddyCallback : c.auth.handleWechatWebCallback;
  if (typeof fn !== 'function') return { handled: true, error: '当前云端组件不支持该登录方式' };
  const { data, error } = await fn.call(c.auth);
  if (error) return { handled: true, error: friendly(error) };
  for (const k of ['code', 'state', 'provider']) url.searchParams.delete(k);
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  return { handled: true, session: data || null };
}

function friendly(err) {
  const code = err && (err.kind || err.code || '');
  const m = (err && err.message) || '请求失败';
  if (String(code).includes('unauthenticated') || String(code).includes('invalid_grant')) return '登录已失效，请重新登录';
  if (m.includes('未打开')) return '该登录方式尚未开启，请改用其他方式';
  if (m.includes('expired') || m.includes('过期')) return '验证码已过期，请重新获取';
  return m;
}

/* ---------- 存档 ---------- */
export async function listSaves() {
  const c = getCloud();
  const { data, error } = await c.database
    .from('saves')
    .select('id, slot, sect_name, founder_name, stage, max_step, disciple_count, revision, updated_at, data')
    .order('slot', { ascending: true });
  if (error) throw new Error(error.message || '读取存档失败');
  return data || [];
}

export async function loadSave(slot) {
  const c = getCloud();
  const { data, error } = await c.database
    .from('saves')
    .select('*')
    .eq('slot', slot)
    .maybeSingle();
  if (error) throw new Error(error.message || '读取存档失败');
  return data;
}

export async function insertSave(save, ownerName) {
  const c = getCloud();
  const row = {
    slot: save.slot,
    sect_name: save.sect.name,
    founder_name: save.sect.founder,
    stage: save.sect.stage,
    max_step: save.stats.peakStep || 1,
    disciple_count: save.disciples.length,
    revision: save.revision || 1,
    data: save,
    owner_name: ownerName || null,
  };
  const { data, error } = await c.database.from('saves').insert(row).select();
  if (error) throw new Error(error.message || '创建存档失败');
  return data && data[0];
}

/* 带修订号校验的写入：不一致时抛 conflict */
export async function updateSave(id, save, expectedRevision, ownerName) {
  const c = getCloud();
  const row = {
    sect_name: save.sect.name,
    founder_name: save.sect.founder,
    stage: save.sect.stage,
    max_step: save.stats.peakStep || 1,
    disciple_count: save.disciples.length,
    revision: expectedRevision + 1,
    data: save,
    updated_at: new Date().toISOString(),
    owner_name: ownerName || null,
  };
  const { data, error } = await c.database
    .from('saves')
    .update(row)
    .eq('id', id)
    .eq('revision', expectedRevision)
    .select();
  if (error) throw new Error(error.message || '保存失败');
  if (!data || data.length === 0) {
    const err = new Error('数据已在其他设备更新，已为你刷新');
    err.conflict = true;
    throw err;
  }
  return data[0];
}

export async function deleteSave(id) {
  const c = getCloud();
  const { data, error } = await c.database.from('saves').delete().eq('id', id).select();
  if (error) throw new Error(error.message || '删除失败');
  return Array.isArray(data) ? data.length : 0;
}

/* ---------- 榜单 ---------- */
export async function syncRanking(save) {
  try {
    const c = getCloud();
    const row = {
      sect_name: save.sect.name,
      founder_name: save.sect.founder,
      season: 1,
      renown: save.sect.renown || 0,
      max_step: save.stats.peakStep || 1,
      disciple_count: save.disciples.length,
      stage: save.sect.stage,
      updated_at: new Date().toISOString(),
    };
    let q = c.database.from('rankings').select('id').eq('season', 1);
    if (currentUid) q = q.eq('owner_id', currentUid);
    else q = q.eq('sect_name', save.sect.name);
    const { data } = await q.limit(1);
    if (data && data.length) {
      await c.database.from('rankings').update(row).eq('id', data[0].id);
    } else {
      await c.database.from('rankings').insert(row);
    }
  } catch (e) {
    /* 榜单同步失败不影响主流程 */
  }
}

export async function fetchRanking(limit = 50) {
  const c = getCloud();
  const { data, error } = await c.database
    .from('rankings')
    .select('sect_name, founder_name, renown, max_step, disciple_count, updated_at')
    .order('renown', { ascending: false })
    .order('max_step', { ascending: false })
    .limit(limit);
  if (error) return [];
  return data || [];
}

/* ---------- 兑换码 ---------- */
export async function redeem(code, slot) {
  const c = getCloud();
  const { data, error } = await c.database.rpc('redeem_code', { p_code: code, p_slot: slot });
  if (error) return { ok: false, reason: 'error', msg: error.message || '兑换失败' };
  return data || { ok: false, reason: 'error' };
}
