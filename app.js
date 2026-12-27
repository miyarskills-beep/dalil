import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { AREAS, SUBJECTS, LEVELS, DAYS, AR, esc, tag, card, btn, field, form, say } from './ui.js';
import { VIEWS } from './views.js';

const app = document.getElementById('app'), who = document.getElementById('who');
let db, me = null, tab = '', quiz = null, run = 0;

// every query goes through here so no error is silently ignored
async function q(build) { const { data, error } = await build(db); if (error) throw error; return data ?? []; }
const message = e => /full/.test(e.message) ? 'اكتمل العدد' : /duplicate|23505/.test(e.message + e.code) ? 'سبق تنفيذ هذا الإجراء' : /not allowed|row-level|permission/.test(e.message) ? 'غير مسموح' : 'تعذر التنفيذ: ' + e.message;

async function home() {
  const shelters = await q(t => t.rpc('list_shelters'));
  return `<div class="hero"><img src="assets/logo-white.png" alt=""><h2>طريقك نحو العلم من الأساس</h2><p style="color:var(--cr)">تمكين .. لبناء غدٍ أفضل</p><p>نعالج الفاقد التعليمي، وننظم الورشات في مراكز الإيواء.</p></div>
  <div class="g">${card('<h3>تشخيص ومسار</h3><p>نبدأ من آخر مهارة أتقنها الطالب.</p>')}${card('<h3>معلمون معتمدون</h3><p>ترشيح واضح الأسباب، والقرار لإنسان.</p>')}${card('<h3>ورشات منظمة</h3><p>يصوّت المشاركون على الموعد، ولا تتكرر المواضيع.</p>')}</div>
  <div class="g">${form('login', 'تسجيل الدخول', field('email', 'البريد الإلكتروني', { type: 'email' }) + field('password', 'كلمة المرور', { type: 'password' }), 'دخول')}
  ${form('signup', 'حساب جديد', field('role', 'نوع الحساب', { options: ['student', 'provider', 'manager', 'institution'].map(r => [r, AR[r]]) }) + field('full_name', 'الاسم المعروض') +
    field('email', 'البريد الإلكتروني', { type: 'email' }) + field('password', 'كلمة المرور (8 على الأقل)', { type: 'password', extra: 'minlength="8"' }) + field('area', 'المنطقة العامة', { options: AREAS }) +
    field('shelter_id', 'المركز (للطالب)', { options: shelters.map(s => [s.id, s.name]) }) + field('shelter_name', 'اسم المركز (لإدارة المركز)', { required: false }) +
    field('subject', 'التخصص (لمقدم الخدمة)', { options: SUBJECTS }) + field('level', 'المرحلة (لمقدم الخدمة)', { options: LEVELS }) + field('days', 'الأيام المتاحة', { options: DAYS }) +
    '<label><input type="checkbox" required> أوافق على سياسة الخصوصية (وولي أمري موافق إن كنت قاصرًا)</label>', 'إنشاء الحساب')}</div>`;
}

async function render() {
  const mine = ++run;
  try {
    const { data: { session } } = await db.auth.getSession();
    me = session ? (await q(t => t.from('profiles').select('*').eq('id', session.user.id)))[0] : null;
    who.innerHTML = session ? esc(me?.full_name) + ' ' + btn('خروج', 'logout', '', 's') : '';
    let html;
    if (!session) html = await home();
    else if (!me || me.status !== 'approved') html = card(`<h3>حسابك ${tag(me?.status || 'pending')}</h3><p>ستظهر الخدمات بعد الاعتماد.</p>${btn('تحديث', 'refresh')}`);
    else {
      const views = VIEWS[me.role];
      if (!views[tab]) tab = Object.keys(views)[0];
      html = `<nav>${Object.keys(views).map(k => btn(k, 'tab', k, k === tab ? 'on' : '')).join('')}</nav>` + await views[tab]({ q, me, quiz }) +
        (me.role === 'admin' ? '' : form('report', 'إبلاغ عن مشكلة', field('body', 'ماذا حدث؟'), 'إرسال البلاغ'));
    }
    if (mine === run) app.innerHTML = html;
  } catch (e) { app.innerHTML = card(`<h3>تعذر تحميل الصفحة</h3><p>${esc(message(e))}</p>${btn('إعادة المحاولة', 'refresh')}`); }
}

const question = k => i => {
  const [a, b] = [[7, 8], [23, 9], [6, 4], [24, 6]][k], x = a + i * [3, 4, 1, 6][k];
  const value = [x + b, x - b, x * b, x / b][k];
  return { text: `${x} ${'+−×÷'[k]} ${b} = ؟`, value, options: [value - 1, value, value + 1 + (i % 2)].sort(() => Math.random() - .5) };
};
const val = id => document.getElementById(id)?.value.trim();
const checked = id => !!document.getElementById(id)?.checked;

const actions = {
  logout: async () => { quiz = null; tab = ''; await db.auth.signOut(); },
  refresh: () => {},
  tab: id => { tab = id; quiz = null; },
  status: (id) => { const [target, new_status] = id.split(':'); return q(t => t.rpc('set_user_status', { target, new_status })); },
  resolve: id => q(t => t.from('reports').update({ resolved: true }).eq('id', id)),
  invite: id => { const [nid, pid] = id.split(':'); return q(t => t.rpc('invite_provider', { nid, pid })); },
  apply: nid => q(t => t.rpc('apply_to_need', { nid })),
  decide: id => { const [aid, ok] = id.split(':'); return q(t => t.rpc('decide_application', { aid, accept: ok === '1' })); },
  close: id => { const [nid, done] = id.split(':'); return q(t => t.rpc('close_need', { nid, done: done === '1' })); },
  vote: id => { const [w, c] = id.split(':'); return q(t => t.from('votes').upsert({ workshop_id: +w, user_id: me.id, choice: +c })); },
  fix: id => { const [wid, choice] = id.split(':'); return q(t => t.rpc('fix_time', { wid, choice })); },
  join: wid => { if (!checked('ok' + wid)) return say('تلزم موافقة ولي الأمر'), false; return q(t => t.rpc('join_workshop', { wid, consent: true })); },
  proxy: wid => { if (!val('g' + wid) || !checked('ok' + wid)) return say('اكتب الاسم وأكد الموافقة'), false; return q(t => t.rpc('join_workshop', { wid, consent: true, guest: val('g' + wid) })); },
  rate: id => { const [w, stars] = id.split(':'); return q(t => t.from('ratings').upsert({ workshop_id: +w, user_id: me.id, stars: +stars })); },
  ask: wid => { if (!val('q' + wid)) return false; return q(t => t.from('questions').insert({ workshop_id: +wid, body: val('q' + wid) })); },
  want: id => q(t => t.from('support_requests').insert({ program_id: +id, shelter_id: me.shelter_id })),
  support: id => { const [rid, ok] = id.split(':'); return q(t => t.rpc('decide_support', { rid, ok: ok === '1' })); },
  diagnose: () => { quiz = { diagnostic: true, i: 0, correct: [], list: [0, 1, 2, 3].flatMap(k => [0, 1].map(question(k))) }; },
  practice: k => { quiz = { diagnostic: false, level: +k, i: 0, correct: [], list: [0, 1, 2].map(question(+k)) }; },
  answer: async v => {
    quiz.correct.push(v !== 'x' && +v === quiz.list[quiz.i].value);
    if (++quiz.i < quiz.list.length) return;
    const done = quiz, score = done.correct.filter(Boolean).length; quiz = null;
    if (done.diagnostic) { const first = done.correct.indexOf(false); await q(t => t.from('progress').insert({ student_id: me.id, level: first < 0 ? 4 : Math.floor(first / 2), pre_score: score })); say('هذا مسارك'); }
    else if (score >= 2) { await q(t => t.from('progress').update({ level: done.level + 1, updated_at: new Date().toISOString() }).eq('student_id', me.id)); say('أتقنت المهارة ✓'); }
    else say('راجع الدرس وحاول مجددًا');
  },
};

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  if (b.classList.contains('d') && !confirm('تأكيد الإجراء؟')) return;
  b.disabled = true;
  try { if (await actions[b.dataset.a](b.dataset.id) !== false) await render(); }
  catch (err) { say(message(err)); }
  b.disabled = false;
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, button = f.querySelector('button'), d = Object.fromEntries(new FormData(f));
  for (const k in d) if (k !== 'password') d[k] = d[k].trim();
  button.disabled = true;
  try {
    const id = f.dataset.f;
    if (id === 'login') { const { error } = await db.auth.signInWithPassword(d); if (error) throw new Error('بيانات الدخول غير صحيحة أو البريد غير مؤكد'); }
    if (id === 'signup') {
      const { email, password, ...meta } = d;
      if (meta.role === 'manager' && !meta.shelter_name) throw new Error('اكتب اسم المركز');
      if (meta.role === 'student' && !meta.shelter_id) throw new Error('لا يوجد مركز معتمد بعد');
      const { data, error } = await db.auth.signUp({ email, password, options: { data: meta } }); if (error) throw error;
      if (!data.session) say('تحقق من بريدك لتأكيد الحساب');
    }
    if (id === 'need') await q(t => t.from('needs').insert({ ...d, seats: +d.seats, shelter_id: me.shelter_id }));
    if (id === 'workshop') {
      const since = new Date(Date.now() - 60 * 864e5).toISOString();
      const same = await q(t => t.from('workshops').select('id').eq('title', d.title).eq('age_group', d.age_group).gte('created_at', since));
      if (same.length && !confirm('قُدمت هذه الورشة للفئة نفسها خلال 60 يومًا. إضافتها رغم ذلك؟')) return;
      const { t1, t2, capacity, ...w } = d;
      await q(t => t.from('workshops').insert({ ...w, capacity: +capacity, times: [t1, t2], shelter_id: me.shelter_id }));
    }
    if (id === 'program') await q(t => t.from('programs').insert(d));
    if (id === 'report') { await q(t => t.from('reports').insert(d)); say('وصل بلاغك للمدير'); }
    await render();
  } catch (err) { say(message(err)); }
  finally { button.disabled = false; }
});

if (SUPABASE_URL.includes('YOUR-PROJECT')) app.innerHTML = card('<h3>خطوة واحدة متبقية</h3><p>ضع رابط مشروع Supabase ومفتاحه في <code dir="ltr">js/config.js</code>. الخطوات في ملف README.</p>');
else { db = createClient(SUPABASE_URL, SUPABASE_KEY); db.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') setTimeout(render); }); render(); }
